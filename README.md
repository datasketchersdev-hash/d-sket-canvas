# D-SKET Canvas

D-SKET Canvas is a shared diagram editor for turning meeting conversations into editable diagrams. This repository includes the editor, API server and a self-hosted Docker Compose setup.

## From meeting to diagram

![A sample meeting in D-SKET Canvas. Speech appears in the transcript as agenda cards and connections are added to the canvas.](docs/media/meeting-to-diagram.gif)

Canvas transcribes the conversation and builds an editable agenda diagram as the meeting progresses. This recording uses synthetic speech and is shortened for the README.

## Run Canvas locally

1. Install Docker with Compose v2. Use Node.js 24 and pnpm 10.33.0 if developing the source.
2. Copy [.env.example](.env.example) to .env and set distinct random values for DATABASE_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET, STORAGE_SECRET and AI_ENCRYPTION_KEY.
3. Follow the [self-hosting guide](docs/dev/self-hosting.md) to initialize PostgreSQL and start Canvas at http://localhost:3000.

The setup uses a private PostgreSQL and Redis network and a persistent local file volume. You can create a local account and edit canvases without third-party credentials.

### Download local meeting models

| Task | Local model | Download |
|---|---|---|
| Speech transcription | faster-whisper `base` | The optional `local-whisper` service downloads it on first startup. |
| Agenda and diagram generation | Qwen2.5 1.5B with Ollama | Run `ollama pull qwen2.5:1.5b` in the optional `local-llm` service. |

The models are downloaded from their upstream projects and stored in Docker volumes. Follow the [local model setup](docs/dev/self-hosting.md#local-meeting-models) for the Compose commands and environment variables.

## Develop the source

~~~sh
pnpm install --frozen-lockfile
pnpm build
pnpm test:unit:frontend
~~~

The [development commands](docs/dev/self-hosting.md#development) start the Vite and NestJS services with hot reload.

## License

[D-SKET Canvas Public Use License 1.0](LICENSE) permits personal and noncommercial use, internal self-hosting by companies, and free redistribution under the same terms. Teams may share work produced during ordinary internal operations through exports or read-only links. Resale, white-label offerings, hosted editing or AI features for customers, and paid processing of customers' meeting material require written commercial permission. Bundled fonts retain their upstream notices in [the font assets directory](packages/frontend/public/landing).

개인과 비영리 목적의 사용, 기업의 내부 설치와 사용, 같은 조건으로 무료 재배포가 가능합니다. 내부 업무에서 만든 결과물은 고객에게 파일이나 읽기 전용 링크로 전달할 수 있습니다. 재판매, 화이트라벨 제공, 고객에게 편집이나 AI 기능을 제공하거나 고객 회의 자료를 유료로 처리하는 경우 별도 서면 허가가 필요합니다. [라이선스 전문](LICENSE)

Report a security issue privately using the instructions in [SECURITY.md](SECURITY.md).
