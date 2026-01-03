#!/usr/bin/env python3
"""
PineScript Reference Downloader
Downloads the Pine Script Reference documentation from TradingView for all versions (v3, v4, v5, v6).
Uses Playwright to render JavaScript content.

Install: pip install playwright beautifulsoup4
         playwright install chromium
"""

import sys
import os

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

import re
import time
import json
from pathlib import Path
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False
    print("WARNING: Playwright not installed. Run: pip install playwright && playwright install chromium")

from bs4 import BeautifulSoup
import html as html_module

# Configuration
VERSIONS = ["v3", "v4", "v5", "v6"]
BASE_REFERENCE_URL = "https://www.tradingview.com/pine-script-reference/"
OUTPUT_DIR = Path("pinescript_reference")

# Request settings
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
}
REQUEST_DELAY = 0.5


class PineScriptReferenceDownloader:
    def __init__(self, versions=None):
        self.versions = versions or VERSIONS
        self.stats = {}
        self.browser = None
        self.page = None

    def setup_directories(self):
        """Create necessary directories."""
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        for version in self.versions:
            (OUTPUT_DIR / version).mkdir(parents=True, exist_ok=True)
        print(f"✓ Created directories in {OUTPUT_DIR}")

    def start_browser(self):
        """Start Playwright browser."""
        if not PLAYWRIGHT_AVAILABLE:
            raise RuntimeError("Playwright not installed")
        
        self.playwright = sync_playwright().start()
        self.browser = self.playwright.chromium.launch(headless=True)
        self.context = self.browser.new_context(
            viewport={'width': 1920, 'height': 1080},
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        )
        self.page = self.context.new_page()
        print("  ✓ Browser started")

    def stop_browser(self):
        """Stop Playwright browser."""
        if self.browser:
            self.browser.close()
            self.playwright.stop()
            print("  ✓ Browser stopped")

    def fetch_page(self, url, wait_selector=None):
        """Fetch a page using Playwright and return its content."""
        try:
            print(f"  → Loading {url}...")
            self.page.goto(url, wait_until='networkidle', timeout=60000)
            
            # Wait for content to load
            if wait_selector:
                self.page.wait_for_selector(wait_selector, timeout=30000)
            else:
                # Wait for reference content
                try:
                    self.page.wait_for_selector('[class*="reference"], [class*="content"], pre, code', timeout=30000)
                except:
                    pass
            
            # Extra wait for dynamic content
            time.sleep(2)
            
            # Get rendered HTML
            html = self.page.content()
            return html
        except Exception as e:
            print(f"  ✗ Failed to fetch {url}: {e}")
            return None

    def extract_reference_items(self, soup, version):
        """Extract all reference items (functions, types, variables, etc.) from the page."""
        items = {
            "functions": [],
            "variables": [],
            "types": [],
            "keywords": [],
            "annotations": [],
            "operators": [],
            "other": []
        }
        
        # Find all sections/items in the reference
        # The reference page typically has sections with function definitions
        
        # Method 1: Look for definition lists or sections
        for section in soup.find_all(['h2', 'h3', 'h4']):
            section_text = section.get_text(strip=True)
            # Check if this is a category header
            
        # Method 2: Look for individual function/variable entries
        # TradingView reference uses specific CSS classes
        
        # Find all anchor tags that could be function names
        all_links = soup.find_all('a', href=True)
        for link in all_links:
            href = link.get('href', '')
            text = link.get_text(strip=True)
            
            # Internal anchors often point to function definitions
            if href.startswith('#'):
                item_id = href[1:]
                if item_id and text:
                    items["other"].append({
                        "id": item_id,
                        "name": text
                    })
        
        # Find all elements with id attributes (function definitions)
        all_ids = soup.find_all(id=True)
        for elem in all_ids:
            item_id = elem.get('id', '')
            if item_id and not item_id.startswith('_'):
                # Determine category based on naming convention
                category = "other"
                if item_id.startswith('fun_'):
                    category = "functions"
                elif item_id.startswith('var_'):
                    category = "variables"
                elif item_id.startswith('type_'):
                    category = "types"
                elif item_id.startswith('kw_'):
                    category = "keywords"
                elif item_id.startswith('op_'):
                    category = "operators"
                elif item_id.startswith('ann_'):
                    category = "annotations"
                
                # Get the content of this section
                content = self.extract_item_content(elem)
                
                if content:
                    items[category].append({
                        "id": item_id,
                        "content": content
                    })
        
        return items

    def extract_item_content(self, elem):
        """Extract the content of a reference item."""
        # Get the element and its siblings until next header
        content_parts = []
        
        # Add the element itself
        content_parts.append(str(elem))
        
        # Get following siblings
        for sibling in elem.find_next_siblings():
            if sibling.name in ['h1', 'h2', 'h3', 'h4'] and sibling.get('id'):
                break
            content_parts.append(str(sibling))
        
        return '\n'.join(content_parts)

    def parse_reference_content(self, html, version):
        """Parse the reference HTML and extract structured content."""
        soup = BeautifulSoup(html, 'html.parser')
        
        # Get title
        title = soup.title.string if soup.title else f"Pine Script Reference {version}"
        
        # Find the main content area
        main_content = soup.find('main') or soup.find('article') or soup.find('div', class_=re.compile(r'content|reference|manual'))
        
        if not main_content:
            main_content = soup.body if soup.body else soup
        
        # Extract all sections with IDs (these are the reference entries)
        sections = []
        
        # Find all elements with IDs that look like reference entries
        for elem in main_content.find_all(id=True):
            item_id = elem.get('id', '')
            
            # Skip navigation/internal IDs
            if not item_id or item_id.startswith('_') or item_id in ['top', 'bottom', 'content', 'main']:
                continue
            
            # Get element tag and text
            tag_name = elem.name
            text_content = elem.get_text(strip=True)[:100]  # First 100 chars
            
            sections.append({
                "id": item_id,
                "tag": tag_name,
                "preview": text_content
            })
        
        return {
            "title": title,
            "version": version,
            "sections_count": len(sections),
            "sections": sections[:50]  # First 50 for preview
        }

    def download_version(self, version):
        """Download reference for a specific version."""
        url = f"{BASE_REFERENCE_URL}{version}/"
        print(f"\n📥 Downloading {version} from {url}")
        
        if not self.browser:
            self.start_browser()
        
        html = self.fetch_page(url)
        if html is None:
            return None
        
        # Save raw HTML
        html_path = OUTPUT_DIR / version / "reference.html"
        html_path.write_text(html, encoding='utf-8')
        print(f"  ✓ Saved raw HTML ({len(html):,} bytes) to {html_path}")
        
        # Parse and analyze
        soup = BeautifulSoup(html, 'html.parser')
        
        # Count different elements
        stats = {
            "html_size": len(html),
            "total_ids": len(soup.find_all(id=True)),
            "headings": {
                "h1": len(soup.find_all('h1')),
                "h2": len(soup.find_all('h2')),
                "h3": len(soup.find_all('h3')),
                "h4": len(soup.find_all('h4')),
            },
            "code_blocks": len(soup.find_all('pre')) + len(soup.find_all('code')),
            "links": len(soup.find_all('a', href=True)),
            "tables": len(soup.find_all('table')),
        }
        
        # Categorize IDs
        id_categories = {
            "fun_": 0,  # functions
            "var_": 0,  # variables
            "type_": 0, # types
            "kw_": 0,   # keywords
            "op_": 0,   # operators
            "ann_": 0,  # annotations
            "other": 0
        }
        
        all_ids = []
        for elem in soup.find_all(id=True):
            item_id = elem.get('id', '')
            if not item_id:
                continue
            
            all_ids.append(item_id)
            
            categorized = False
            for prefix in ["fun_", "var_", "type_", "kw_", "op_", "ann_"]:
                if item_id.startswith(prefix):
                    id_categories[prefix] += 1
                    categorized = True
                    break
            
            if not categorized:
                id_categories["other"] += 1
        
        stats["id_categories"] = id_categories
        stats["sample_ids"] = all_ids[:20]
        
        self.stats[version] = stats
        
        # Save stats
        stats_path = OUTPUT_DIR / version / "stats.json"
        with open(stats_path, 'w', encoding='utf-8') as f:
            json.dump(stats, f, indent=2)
        
        print(f"  ✓ Stats: {stats['total_ids']} IDs, {stats['code_blocks']} code blocks")
        print(f"    Categories: fun={id_categories['fun_']}, var={id_categories['var_']}, type={id_categories['type_']}")
        
        return stats

    def create_markdown_reference(self, version):
        """Convert HTML reference to clean Markdown format."""
        html_path = OUTPUT_DIR / version / "reference.html"
        if not html_path.exists():
            return None
        
        html = html_path.read_text(encoding='utf-8')
        soup = BeautifulSoup(html, 'html.parser')
        
        # Find all reference entries - TradingView uses tv-pine-reference-item class
        entries = []
        
        # Method 1: Find by tv-pine-reference-item class
        for item in soup.find_all(class_='tv-pine-reference-item'):
            item_id = item.get('id', '')
            if not item_id:
                continue
            
            # Determine type from ID prefix
            entry_type = "other"
            name = item_id
            
            if item_id.startswith('fun_'):
                entry_type = "function"
                name = item_id[4:]
            elif item_id.startswith('var_'):
                entry_type = "variable"
                name = item_id[4:]
            elif item_id.startswith('type_'):
                entry_type = "type"
                name = item_id[5:]
            elif item_id.startswith('kw_'):
                entry_type = "keyword"
                name = item_id[3:]
            elif item_id.startswith('op_'):
                entry_type = "operator"
                name = item_id[3:]
            elif item_id.startswith('an_'):
                entry_type = "annotation"
                name = item_id[3:]  # e.g. an_@version= -> @version=
            elif item_id.startswith('const_'):
                entry_type = "constant"
                name = item_id[6:]
            else:
                continue  # Skip non-reference items
            
            def clean_text(text):
                """Clean text: decode HTML entities, normalize whitespace."""
                if not text:
                    return ""
                # Decode HTML entities
                text = html_module.unescape(text)
                # Replace non-breaking spaces with regular spaces
                text = text.replace('\u00a0', ' ').replace('\xa0', ' ')
                # Normalize whitespace
                text = ' '.join(text.split())
                return text
            
            def clean_code(elem):
                """Clean code: decode entities, preserve newlines from <br> tags."""
                if not elem:
                    return ""
                # Replace <br> tags with newlines before extracting text
                for br in elem.find_all('br'):
                    br.replace_with('\n')
                text = elem.get_text()
                text = html_module.unescape(text)
                text = text.replace('\u00a0', ' ').replace('\xa0', ' ')
                # Clean up lines
                lines = text.split('\n')
                return '\n'.join(line.rstrip() for line in lines if line.strip())
            
            # Extract header (function/variable name)
            header = item.find(class_='tv-pine-reference-item__header')
            if header:
                name = clean_text(header.get_text(strip=True))
            
            # Extract description
            description = ""
            text_divs = item.find_all(class_='tv-pine-reference-item__text')
            if text_divs:
                description = clean_text(text_divs[0].get_text(strip=True))
            
            # Extract syntax
            syntax = ""
            syntax_pre = item.find(class_='tv-pine-reference-item__syntax')
            if syntax_pre:
                syntax = clean_code(syntax_pre)
            
            # Extract example code
            example = ""
            example_pre = item.find(class_='tv-pine-reference-item__example')
            if example_pre:
                example = clean_code(example_pre)
            
            # Extract returns info
            returns = ""
            returns_div = item.find(class_='tv-pine-reference-item__returns')
            if returns_div:
                returns = clean_text(returns_div.get_text(strip=True))
            
            entries.append({
                "id": item_id,
                "name": name,
                "type": entry_type,
                "description": description[:1000],
                "syntax": syntax[:500] if syntax else "",
                "example": example[:500] if example else "",
                "returns": returns[:200] if returns else ""
            })
        
        # Group entries by type
        by_type = {}
        for entry in entries:
            t = entry["type"]
            if t not in by_type:
                by_type[t] = []
            by_type[t].append(entry)
        
        # Generate Markdown
        md_lines = [
            f"# Pine Script Reference {version.upper()}",
            f"",
            f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}*",
            f"",
            f"Total entries: {len(entries)}",
            ""
        ]
        
        # Table of contents
        md_lines.append("## Table of Contents")
        md_lines.append("")
        for entry_type, items in sorted(by_type.items()):
            md_lines.append(f"- [{entry_type.title()}s ({len(items)})](#{entry_type}s)")
        md_lines.append("")
        
        # Content by type
        for entry_type, items in sorted(by_type.items()):
            md_lines.append(f"## {entry_type.title()}s")
            md_lines.append("")
            
            for item in sorted(items, key=lambda x: x["name"]):
                md_lines.append(f"### {item['name']}")
                if item["syntax"]:
                    md_lines.append(f"**Syntax:**")
                    md_lines.append(f"```pine")
                    md_lines.append(item["syntax"])
                    md_lines.append("```")
                if item["description"]:
                    md_lines.append(f"{item['description']}")
                if item.get("returns"):
                    md_lines.append(f"\n**Returns:** {item['returns']}")
                if item.get("example"):
                    md_lines.append(f"\n**Example:**")
                    md_lines.append(f"```pine")
                    md_lines.append(item["example"])
                    md_lines.append("```")
                md_lines.append("")
        
        md_path = OUTPUT_DIR / version / "reference.md"
        md_path.write_text('\n'.join(md_lines), encoding='utf-8')
        print(f"  ✓ Created Markdown: {md_path} ({len(entries)} entries)")
        
        # Create short index file
        self.create_index_file(version, entries, by_type)
        
        return len(entries)
    
    def create_index_file(self, version, entries, by_type):
        """Create a short index file with one-line descriptions."""
        idx_lines = [
            f"# Pine Script {version.upper()} - Quick Reference Index",
            f"",
            f"*Total: {len(entries)} entries*",
            ""
        ]
        
        # Order of categories
        category_order = ["function", "variable", "constant", "type", "keyword", "operator", "annotation"]
        
        for cat in category_order:
            if cat not in by_type:
                continue
            items = by_type[cat]
            
            idx_lines.append(f"## {cat.title()}s ({len(items)})")
            idx_lines.append("")
            idx_lines.append("| Name | Description |")
            idx_lines.append("|------|-------------|")
            
            for item in sorted(items, key=lambda x: x["name"].lower()):
                name = item["name"]
                # Get first sentence of description, max 80 chars
                desc = item.get("description", "")
                if desc:
                    # Take first sentence
                    first_sent = desc.split('.')[0]
                    if len(first_sent) > 80:
                        first_sent = first_sent[:77] + "..."
                    desc = first_sent
                # Escape pipe characters
                desc = desc.replace("|", "\\|")
                name = name.replace("|", "\\|")
                idx_lines.append(f"| `{name}` | {desc} |")
            
            idx_lines.append("")
        
        idx_path = OUTPUT_DIR / version / "index.md"
        idx_path.write_text('\n'.join(idx_lines), encoding='utf-8')
        print(f"  ✓ Created Index: {idx_path}")

    def test_download(self, version="v5"):
        """Test download quality for a specific version."""
        print(f"\n{'='*60}")
        print(f"   Testing Pine Script Reference Download: {version}")
        print(f"{'='*60}")
        
        self.setup_directories()
        
        try:
            stats = self.download_version(version)
            if stats:
                self.create_markdown_reference(version)
                
                print(f"\n📊 Download Quality Report for {version}:")
                print(f"   HTML Size: {stats['html_size']:,} bytes")
                print(f"   Total IDs: {stats['total_ids']}")
                print(f"   Functions: {stats['id_categories']['fun_']}")
                print(f"   Variables: {stats['id_categories']['var_']}")
                print(f"   Types: {stats['id_categories']['type_']}")
                print(f"   Code blocks: {stats['code_blocks']}")
                print(f"\n   Sample IDs: {stats['sample_ids'][:10]}")
        finally:
            self.stop_browser()
            
        return stats

    def download_all(self):
        """Download reference for all versions."""
        print(f"\n{'='*60}")
        print(f"   Pine Script Reference Downloader")
        print(f"   Versions: {', '.join(self.versions)}")
        print(f"{'='*60}")
        
        self.setup_directories()
        
        try:
            for version in self.versions:
                self.download_version(version)
                self.create_markdown_reference(version)
        finally:
            self.stop_browser()
        
        # Summary
        print(f"\n{'='*60}")
        print("📊 Summary")
        for version, stats in self.stats.items():
            print(f"\n  {version}:")
            print(f"    HTML: {stats['html_size']:,} bytes")
            print(f"    Functions: {stats['id_categories']['fun_']}")
            print(f"    Variables: {stats['id_categories']['var_']}")
            print(f"    Types: {stats['id_categories']['type_']}")
        
        print(f"\n✅ All versions downloaded to {OUTPUT_DIR.absolute()}")
        print(f"{'='*60}")


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="Download Pine Script Reference")
    parser.add_argument("--test", "-t", action="store_true", help="Test download quality with v5")
    parser.add_argument("--version", "-v", type=str, help="Download specific version (v3, v4, v5, v6)")
    parser.add_argument("--all", "-a", action="store_true", help="Download all versions")
    
    args = parser.parse_args()
    
    downloader = PineScriptReferenceDownloader()
    
    if args.test:
        downloader.test_download("v5")
    elif args.version:
        downloader.setup_directories()
        downloader.download_version(args.version)
        downloader.create_markdown_reference(args.version)
    elif args.all:
        downloader.download_all()
    else:
        # Default: test v5
        downloader.test_download("v5")
