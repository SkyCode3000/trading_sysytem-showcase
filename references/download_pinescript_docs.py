#!/usr/bin/env python3
"""
PineScript Documentation Downloader
Downloads the complete PineScript documentation from TradingView for offline use.
Includes images and fixes links for local navigation.
"""

import sys
import os

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
import re
import time
import hashlib
import urllib.parse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from bs4 import BeautifulSoup

# Configuration
BASE_URL = "https://www.tradingview.com/pine-script-docs/"
REFERENCE_URL = "https://www.tradingview.com/pine-script-reference/v5/"
OUTPUT_DIR = Path("pinescript_docs")
IMAGES_DIR = OUTPUT_DIR / "images"
CSS_DIR = OUTPUT_DIR / "css"
JS_DIR = OUTPUT_DIR / "js"

# Request settings
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
}
REQUEST_DELAY = 0.5  # Delay between requests in seconds
MAX_WORKERS = 4  # Number of parallel download threads


class PineScriptDocsDownloader:
    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.visited_urls = set()
        self.downloaded_images = {}
        self.all_pages = {}

    def setup_directories(self):
        """Create necessary directories."""
        for directory in [OUTPUT_DIR, IMAGES_DIR, CSS_DIR, JS_DIR]:
            directory.mkdir(parents=True, exist_ok=True)
        print(f"✓ Created directories in {OUTPUT_DIR}")

    def normalize_url(self, url, base_url=None):
        """Normalize URL to absolute form."""
        if base_url is None:
            base_url = BASE_URL
        if url.startswith("//"):
            return "https:" + url
        elif url.startswith("/"):
            parsed = urllib.parse.urlparse(base_url)
            return f"{parsed.scheme}://{parsed.netloc}{url}"
        elif not url.startswith(("http://", "https://")):
            return urllib.parse.urljoin(base_url, url)
        return url

    def is_docs_url(self, url):
        """Check if URL belongs to PineScript documentation."""
        return (
            url.startswith(BASE_URL) or
            url.startswith(REFERENCE_URL) or
            "/pine-script-docs/" in url or
            "/pine-script-reference/" in url
        )

    def url_to_filename(self, url):
        """Convert URL to local filename."""
        parsed = urllib.parse.urlparse(url)
        path = parsed.path.strip("/")

        if not path or path.endswith("/"):
            path = path.rstrip("/") + "/index"

        # Remove pine-script-docs prefix for cleaner structure
        path = re.sub(r"^pine-script-docs/?", "", path)
        path = re.sub(r"^pine-script-reference/v5/?", "reference/", path)

        if not path:
            path = "index"

        # Ensure .html extension
        if not path.endswith(".html"):
            path += ".html"

        return path

    def download_file(self, url, save_path, expected_type=None):
        """Download a file and save it locally."""
        try:
            # Add Referer header for CDN resources
            headers = {"Referer": "https://www.tradingview.com/"}
            response = self.session.get(url, timeout=30, headers=headers)
            response.raise_for_status()

            # Check Content-Type to avoid saving HTML as images
            content_type = response.headers.get('Content-Type', '')
            if 'text/html' in content_type:
                print(f"  ⚠ Got HTML instead of file (blocked by CDN): {url}")
                return False

            # Verify we got an image if expected
            if expected_type == 'image':
                if not any(t in content_type for t in ['image/', 'application/octet-stream']):
                    print(f"  ⚠ Unexpected content type '{content_type}' for image: {url}")
                    return False

            save_path.parent.mkdir(parents=True, exist_ok=True)
            save_path.write_bytes(response.content)
            return True
        except Exception as e:
            print(f"  ✗ Failed to download {url}: {e}")
            return False

    def download_image(self, img_url, base_url):
        """Download image and return local path."""
        img_url = self.normalize_url(img_url, base_url)

        if img_url in self.downloaded_images:
            return self.downloaded_images[img_url]

        # Generate filename from URL hash to avoid conflicts
        url_hash = hashlib.md5(img_url.encode()).hexdigest()[:8]
        ext = Path(urllib.parse.urlparse(img_url).path).suffix or ".png"
        filename = f"{url_hash}{ext}"
        local_path = IMAGES_DIR / filename

        if not local_path.exists():
            if self.download_file(img_url, local_path, expected_type='image'):
                print(f"  ✓ Downloaded image: {filename}")
            else:
                return img_url  # Return original URL on failure

        relative_path = f"images/{filename}"
        self.downloaded_images[img_url] = relative_path
        return relative_path

    def download_asset(self, asset_url, asset_type, base_url):
        """Download CSS/JS asset and return local path."""
        asset_url = self.normalize_url(asset_url, base_url)

        url_hash = hashlib.md5(asset_url.encode()).hexdigest()[:8]
        parsed = urllib.parse.urlparse(asset_url)
        filename = Path(parsed.path).name or f"asset_{url_hash}"

        if asset_type == "css":
            local_path = CSS_DIR / filename
            relative_path = f"css/{filename}"
        else:
            local_path = JS_DIR / filename
            relative_path = f"js/{filename}"

        if not local_path.exists():
            self.download_file(asset_url, local_path)

        return relative_path

    def fetch_page(self, url):
        """Fetch a page and return its content."""
        try:
            time.sleep(REQUEST_DELAY)
            response = self.session.get(url, timeout=30)
            response.raise_for_status()
            return response.text
        except Exception as e:
            print(f"  ✗ Failed to fetch {url}: {e}")
            return None

    def extract_links(self, soup, base_url):
        """Extract all documentation links from page."""
        links = set()
        for a in soup.find_all("a", href=True):
            href = a["href"]
            # Remove anchor
            href = href.split("#")[0]
            if not href:
                continue

            full_url = self.normalize_url(href, base_url)
            if self.is_docs_url(full_url):
                links.add(full_url)
        return links

    def process_html(self, html, url):
        """Process HTML content: download assets and fix links."""
        soup = BeautifulSoup(html, "html.parser")
        current_filename = self.url_to_filename(url)
        current_depth = current_filename.count("/")
        prefix = "../" * current_depth

        # Download and fix images
        for img in soup.find_all("img", src=True):
            src = img["src"]
            if src.startswith("data:"):
                continue
            local_path = self.download_image(src, url)
            img["src"] = prefix + local_path

        # Fix srcset for responsive images
        for img in soup.find_all("img", srcset=True):
            srcset = img["srcset"]
            new_srcset = []
            for item in srcset.split(","):
                parts = item.strip().split()
                if parts:
                    src = parts[0]
                    if not src.startswith("data:"):
                        local_path = self.download_image(src, url)
                        parts[0] = prefix + local_path
                    new_srcset.append(" ".join(parts))
            img["srcset"] = ", ".join(new_srcset)

        # Fix internal links
        for a in soup.find_all("a", href=True):
            href = a["href"]
            anchor = ""
            if "#" in href:
                href, anchor = href.split("#", 1)
                anchor = "#" + anchor

            if not href:
                continue

            full_url = self.normalize_url(href, url)
            if self.is_docs_url(full_url):
                local_filename = self.url_to_filename(full_url)
                a["href"] = prefix + local_filename + anchor

        # Add basic offline styling
        style_tag = soup.new_tag("style")
        style_tag.string = """
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                max-width: 1200px;
                margin: 0 auto;
                padding: 20px;
                line-height: 1.6;
            }
            img { max-width: 100%; height: auto; }
            pre, code {
                background: #f4f4f4;
                padding: 2px 6px;
                border-radius: 3px;
                overflow-x: auto;
            }
            pre { padding: 16px; }
            a { color: #2962ff; }
            nav { margin-bottom: 20px; padding: 10px; background: #f8f8f8; }
        """
        if soup.head:
            soup.head.append(style_tag)

        return str(soup)

    def crawl_documentation(self):
        """Crawl all documentation pages."""
        print("\n📚 Starting documentation crawl...")

        to_visit = {BASE_URL}

        while to_visit:
            url = to_visit.pop()
            if url in self.visited_urls:
                continue

            self.visited_urls.add(url)
            filename = self.url_to_filename(url)
            print(f"\n→ Fetching: {url}")
            print(f"  → Save as: {filename}")

            html = self.fetch_page(url)
            if html is None:
                continue

            soup = BeautifulSoup(html, "html.parser")

            # Extract new links
            new_links = self.extract_links(soup, url)
            for link in new_links:
                if link not in self.visited_urls:
                    to_visit.add(link)

            # Store page for processing
            self.all_pages[url] = html

            print(f"  ✓ Found {len(new_links)} links, {len(to_visit)} pages remaining")

    def process_all_pages(self):
        """Process all downloaded pages."""
        print(f"\n📝 Processing {len(self.all_pages)} pages...")

        for url, html in self.all_pages.items():
            filename = self.url_to_filename(url)
            filepath = OUTPUT_DIR / filename

            print(f"  → Processing: {filename}")
            processed_html = self.process_html(html, url)

            filepath.parent.mkdir(parents=True, exist_ok=True)
            filepath.write_text(processed_html, encoding="utf-8")

    def create_index(self):
        """Create a navigation index page."""
        print("\n📋 Creating navigation index...")

        pages = []
        for url in sorted(self.all_pages.keys()):
            filename = self.url_to_filename(url)
            # Extract title from HTML
            soup = BeautifulSoup(self.all_pages[url], "html.parser")
            title = soup.title.string if soup.title else filename
            title = title.replace(" — Pine Script™ v5 User Manual", "").strip()
            pages.append((filename, title))

        html = """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>PineScript Documentation - Offline</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 900px;
            margin: 0 auto;
            padding: 40px 20px;
            background: #fafafa;
        }
        h1 { color: #131722; border-bottom: 2px solid #2962ff; padding-bottom: 10px; }
        .search {
            width: 100%; padding: 12px; font-size: 16px;
            border: 1px solid #ddd; border-radius: 4px; margin-bottom: 20px;
        }
        ul { list-style: none; padding: 0; }
        li { margin: 8px 0; }
        a {
            color: #2962ff; text-decoration: none;
            display: block; padding: 8px 12px;
            background: white; border-radius: 4px;
            border: 1px solid #eee;
        }
        a:hover { background: #f0f0f0; }
        .stats { color: #666; margin-bottom: 20px; }
    </style>
</head>
<body>
    <h1>📚 PineScript Documentation (Offline)</h1>
    <p class="stats">Total pages: """ + str(len(pages)) + """</p>
    <input type="text" class="search" placeholder="Search pages..." onkeyup="filterPages(this.value)">
    <ul id="pages">
"""
        for filename, title in pages:
            html += f'        <li><a href="{filename}">{title}</a></li>\n'

        html += """    </ul>
    <script>
        function filterPages(query) {
            const items = document.querySelectorAll('#pages li');
            query = query.toLowerCase();
            items.forEach(item => {
                const text = item.textContent.toLowerCase();
                item.style.display = text.includes(query) ? '' : 'none';
            });
        }
    </script>
</body>
</html>"""

        index_path = OUTPUT_DIR / "index.html"
        index_path.write_text(html, encoding="utf-8")
        print(f"  ✓ Created {index_path}")

    def run(self):
        """Run the complete download process."""
        print("=" * 60)
        print("   PineScript Documentation Downloader")
        print("=" * 60)

        self.setup_directories()
        self.crawl_documentation()
        self.process_all_pages()
        self.create_index()

        print("\n" + "=" * 60)
        print("✅ Download complete!")
        print(f"   Pages downloaded: {len(self.all_pages)}")
        print(f"   Images downloaded: {len(self.downloaded_images)}")
        print(f"   Output directory: {OUTPUT_DIR.absolute()}")
        print(f"\n   Open {OUTPUT_DIR / 'index.html'} in your browser to browse offline.")
        print("=" * 60)


if __name__ == "__main__":
    downloader = PineScriptDocsDownloader()
    downloader.run()
