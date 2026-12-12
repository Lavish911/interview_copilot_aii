# Interview Copilot AI

Practice an interview question, then check which parts of your notes the answer used. The React workspace supports typed and spoken questions, mock interviews, résumé feedback and coding exercises. A Node.js server handles document retrieval, provider selection and Socket.IO responses.

**[Open the app](https://interview-copilot-aii.vercel.app/)** · [Backend health](https://interview-copilot-aii.onrender.com/health) · [Run locally](#run-locally) · [Tests](#tests)

## Try a question with a source

Open **Copilot** and ask “How would you explain an idempotent API?” to try a general question. For document-based practice, use a server with an embedding provider configured.

1. Open **Docs & RAG**, choose **Technical Doc** and paste this fictional project note.

   > Our booking API accepts an idempotency key. If the same request arrives twice, we return the original reservation ID. We keep the key for 24 hours.

2. Select **Index Technical Doc into RAG**. Wait for the document to appear in the active session.
3. Return to **Copilot** and ask “How long does our booking API keep an idempotency key?”
4. Look for **24 hours** and expand **Retrieved Source Citations**. Compare the excerpt with the answer. A passage match shows what the model received. It cannot verify every generated claim.

The [answer panel](client/src/components/SuggestionPanel.jsx) distinguishes three cases.

| Label | Meaning |
| --- | --- |
| Grounded in N passages | The online model received matching passages. You can inspect filenames, excerpt text and similarity scores. |
| General AI | The online model answered without a matching passage. |
| Offline Engine | The server used its built-in answer library. This path cannot answer from uploaded notes. |

## How a question travels through the app

1. **Index the document.** The [uploader](client/src/components/ResumeUploader.jsx) accepts pasted text or a file. The [Express server](server/server.js) parses PDF, DOCX, TXT and Markdown, with a 5 MB file limit. Image transcription requires a vision provider.
2. **Find related passages.** The [retrieval engine](server/rag_engine.js) splits text into overlapping chunks, removes duplicates and stores embeddings by session. At question time it ranks that session’s passages by cosine similarity.
3. **Generate the answer.** For text questions, the [AI engine](server/ai_engine.js) tries configured OpenAI and Gemini providers in that order, then falls back to the built-in library. Image prompts use the Gemini path. Embedding selection is separate from answer generation.
4. **Show the evidence.** [SpeechInput](client/src/components/SpeechInput.jsx) sends a `question` event. Gemini can stream `answerChunk` events while it generates text. The server sends `rag:contextUsed` with the retrieval status and `answer` with the final text. The OpenAI path returns a complete answer.

The workspace also includes [mock interviews](client/src/components/MockInterview_UI.jsx), [résumé analysis](client/src/components/ResumeAnalyzer.jsx), [coding practice](client/src/components/CodeEditor.jsx), [speech analytics](client/src/components/Analytics.jsx) and [optional screen context](client/src/components/ScreenWatcher.jsx). Voice and screen features depend on browser support and permission.

## Run locally

Use Node.js 22.12+ and npm. Install both workspaces from the repository root.

```sh
git clone https://github.com/Lavish911/interview_copilot_aii.git
cd interview_copilot_aii
npm install
npm run build
npm run dev
```

Open `http://localhost:3000`. The server serves the built React client. Run `npm run build` again after changing the frontend, or run `npm --prefix client run dev` in a second terminal for live edits.

With no provider keys, the local server can answer some common questions using its built-in library. Indexing and semantic search need a working embedding provider. To enable them, copy [.env.example](.env.example) to `.env` at the repository root, configure a provider and restart the server. Keep keys on the server.

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY`, `OPENAI_KEY` | Configure either or both providers. Additional Gemini keys can use numbered suffixes such as `GEMINI_API_KEY_1`. |
| `RAG_EMBEDDING_PROVIDER` | `auto` tries Gemini first and OpenAI second. Choose `gemini` or `openai` to use a single provider. |
| `GEMINI_EMBEDDING_MODEL`, `OPENAI_EMBEDDING_MODEL` | Override the default embedding models, `gemini-embedding-001` and `text-embedding-3-small`. |
| `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP` | Defaults of 800 and 150 characters. |
| `RAG_TOP_K`, `RAG_MIN_SCORE` | Retrieve up to four passages with similarity of at least 0.30 by default. |
| `RAG_MAX_CHUNKS_PER_DOC` | The engine defaults to 150 chunks. The example environment sets 200. |
| `PORT`, `CORS_ORIGINS`, `VITE_SOCKET_URL` | Server port, allowed browser origins and the optional client build-time backend URL. See [deployment notes](DEPLOYMENT.md). |

### Inspect retrieval without generating an answer

These local requests use the same session ID. The second asks for retrieval results only, so you can inspect `sources` and `retrievalStatus` independently of the generated answer. Embedding API calls still apply.

```sh
curl http://localhost:3000/api/rag/documents \
  -H 'Content-Type: application/json' -H 'x-session-id: booking-example' \
  -d '{"filename":"booking.md","docType":"technical_doc","text":"Our booking API keeps the idempotency key for 24 hours."}'

curl http://localhost:3000/api/rag/query \
  -H 'Content-Type: application/json' -H 'x-session-id: booking-example' \
  -d '{"question":"How long does the booking API keep the idempotency key?","retrieveOnly":true}'
```

## Data handling

Use fictional or redacted material for practice. Configured providers can receive questions, document text, retrieved passages and images. Server-side session IDs separate working sets. The HTTP API accepts a client-supplied session ID, so this mechanism alone cannot authenticate a user.

The default index lives in memory. Disconnecting a socket clears its document scope. Standalone HTTP sessions have no socket disconnect event. Remove a document with `DELETE /api/rag/documents/:docId` using its original session ID. Setting `RAG_VECTOR_STORE_PATH` writes snapshots to disk that can include document text and vectors.

## Tests

Run these from the repository root. The live system checks are separate and can use provider quota.

| Command | What it exercises |
| --- | --- |
| `npm run test:unit` | [Provider validation, errors and retries](tests/ai_engine.test.js) |
| `npm run test:rag` | [Chunking, ranking, citations, document lifecycle and fallback behavior](tests/rag_engine.test.js) |
| `npm run test:isolation` | [Two simultaneous clients and their session state](tests/isolation_two_client.js) |
| `npm run test:all` | The three suites above |
| `npm run test:system` | [End-to-end checks](tests/system_verify.js) for server health, document upload, retrieval, the socket connection and interview workflows |

[MIT license](https://opensource.org/licenses/MIT)
