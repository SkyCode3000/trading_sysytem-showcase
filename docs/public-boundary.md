# Public snapshot boundary

## Retained

- The original React/Vite application source and static assets.
- Selected source files from the original API and service layer.
- A standalone offline dashboard preview backed only by synthetic fixtures.
- A filtered subset of the original commit history for the retained source.

## Removed from the snapshot and its history

- Pine compiler, intermediate representation, runtime, and GPU engine modules.
- Private strategy datasets, library exports, and strategy source artifacts.
- Unit, integration, and end-to-end test files and fixtures.
- Deployment and container configuration, browser profiles, profiling output, and local environment files.
- The API build manifests that referenced the omitted engine components.

History was rewritten after filtering so removed files are not available through earlier commits in this repository. The original private repository is separate and unchanged.

## Limits

This is a source showcase, not a full backend release. Some API modules depend on omitted engine components and cannot be built as a complete server from this snapshot. The offline dashboard runs independently and makes no requests to a server.

Public visibility cannot prevent cloning, copying, or reverse engineering of included files. Keep all material that must remain confidential out of the public repository.
