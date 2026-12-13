# Interview Copilot AI

Pick a question from the practice bank, dictate your own or share audio from a browser tab. Ask follow-ups, compare answers with passages from your notes and export the conversation. The React workspace also includes mock interviews, résumé review and a JavaScript lab. A Node.js server handles retrieval and streams answers over Socket.IO.

**[Windows installer](https://github.com/Lavish911/interview_copilot_aii/releases/latest/download/Interview-Copilot-Setup.exe)** · [Portable EXE](https://github.com/Lavish911/interview_copilot_aii/releases/latest/download/Interview-Copilot-Portable.exe) · [Checksums and releases](https://github.com/Lavish911/interview_copilot_aii/releases/latest)

**[Open the website](https://interview-copilot-aii.vercel.app/)** · [Backend health](https://interview-copilot-aii.onrender.com/health) · [Run locally](#run-locally) · [Tests](#tests)

## Windows desktop

Use the **installer** for a Start menu shortcut or the **portable EXE** to launch without installing. Both are Windows x64 builds. These binaries are unsigned. Check the SHA-256 against the release before running. Use **? → Check for updates** to find new versions. The website remains available separately.

Open **Copilot** and choose **System audio** to transcribe computer playback or **Microphone** to dictate. Get permission before capturing any conversation. System audio includes notifications and other apps. The video track is discarded, and speech clips go to the server and Gemini after pauses. For dictation, wait for words to appear before stopping. **Capture** takes a separate screenshot for review. Send that image with **Answer** or Enter. AI features require internet access. App settings are kept locally and separate from browser settings.

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + Space | Minimize and stop listening, or restore without restarting audio |
| Ctrl + Shift + P | Toggle always on top |
| Ctrl + Shift + J | Switch between compact and full size |
| Ctrl + Shift + K | Stop listening |

**Privacy** requests [Windows capture exclusion](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity) for the main window. Remote access tools, other windows and some recording methods can still expose content. Never rely on it for confidentiality. Follow the rules of your meeting or interview.

### Build a Windows release

From the repository root on Windows with Node.js and npm installed, run

```powershell
npm install
npm --prefix desktop ci --workspaces=false
node --test desktop/voice.test.cjs
npm --prefix desktop run dist
& '.\desktop\dist\win-unpacked\Interview Copilot.exe' --self-test
```

The isolated self-test checks the bundled interface, live connection, window controls and audio processing using a generated tone without requesting access to devices. Its report is in `%TEMP%\interview-copilot-self-test.json`. The builder puts both executables in `desktop/dist`. The app bundles the Vite interface, uses a sandboxed renderer and connects to the hosted service. Provider credentials stay on the server.

## Try a question with a source

Open **Copilot** and ask “How would you explain an idempotent API?” to try a general question. For document-based practice, use a server with an embedding provider configured.

1. Open **Docs**, choose **Technical Doc** and paste this fictional project note.

   > Our booking API accepts an idempotency key. If the same request arrives twice, we return the original reservation ID. We keep the key for 24 hours.

2. Select **Add Technical Doc**. Wait for the document to appear in the active session.
3. Return to **Copilot** and ask “How long does our booking API keep an idempotency key?”
4. Look for **24 hours** and expand **Source passages**. Compare the excerpt with the answer. A passage match shows what the model received. It cannot verify every generated claim.

The [answer panel](client/src/components/SuggestionPanel.jsx) distinguishes three cases.

| Label | Meaning |
| --- | --- |
| Grounded in N passages | The online model received matching passages. You can inspect filenames, excerpt text and similarity scores. |
| General AI | The online model answered without a matching passage. |
| Practice library | The server used its built-in answer library. This path cannot answer from uploaded notes. |

## How a question travels through the app

1. **Index the document.** The [uploader](client/src/components/ResumeUploader.jsx) accepts pasted text or a file. The [Express server](server/server.js) parses PDF, DOCX, TXT and Markdown, with a 5 MB file limit. Image transcription requires a vision provider.
2. **Find related passages.** The [retrieval engine](server/rag_engine.js) splits text into overlapping chunks, removes duplicates and stores embeddings by session. At question time it ranks that session’s passages by cosine similarity.
3. **Generate the answer.** The [AI engine](server/ai_engine.js) uses Gemini 3.5 Flash-Lite for quick spoken questions. [Gemini 4 Hydrogen](https://aistudio.google.com/docs/whats-new-gemini-4-hydrogen) handles introductions, personal examples and typed questions with low thinking effort. Detailed answers, images and implementation tasks use medium effort. Flash models provide alternatives when Hydrogen is unavailable. Audio clips start with Gemini 3.5 Flash-Lite. The standard server disables OpenAI and uses Gemini Embedding 001 for document indexing.
4. **Show the evidence.** The [workspace](client/src/App.jsx) sends a `question` event. Gemini can stream `answerChunk` events. The server sends `rag:contextUsed` with the retrieval status and `answer` with the final text. The server keeps up to 80 short text exchanges in memory per connection. It sends the latest four and up to two matching older exchanges for follow-ups. Clearing the conversation, disconnecting or removing a document clears this context.

## Practice modes

- **Home** has 20 searchable prompts. Start a mock with a prompt or bring it into Copilot.
- **Copilot** accepts text, microphone dictation, shared tab audio and screenshots. Browser live captions appear while you speak. Desktop clips are transcribed after pauses. Technical terms and spellings from the active résumé are corrected before submission. Edit the draft or undo corrections before sending. Auto-answer is off by default and only submits new speech when the draft is empty, no image is attached and the previous request has finished.
- **Mock** offers timed answers, dictation, feedback, retries and follow-ups. AI scores are practice estimates. When AI scoring is unavailable, the app gives a basic check and leaves the score blank.
- **Résumé** compares a résumé with a target role and job description. **Code** runs JavaScript in a browser worker and can bring code into Copilot for review.
- **Review** shows the last 80 answers in this tab. Export before reloading. Clear removes the conversation and follow-up context while keeping indexed documents. Saving mock feedback and answers in this browser is optional and limited to 50 entries.

### Personalize spoken answers

In **Settings**, choose **Conversational** and **Concise**. Add two or three sentences under **How I speak** to guide phrasing. The example is saved in this browser and shared with the answer provider. Use invented details and avoid names or confidential content. Add tricky product names under **Extra spellings**. For automatic answers, check **Auto-answer** before speaking. New questions wait while an answer is streaming. Use **Edit instead** to review queued text.

Live voice requests try a faster model for concise replies and can retrieve strong word matches directly from indexed passages. Other queries still use embeddings. Lexical hits have no cosine score. The default answer length is a preference, and code or detailed requests can take more space.

### Rehearse and review

1. Start **Copilot**. Use **Tab audio** to listen to a consenting practice partner, or **Microphone** to dictate questions yourself. Enable **Auto-answer** to filter small talk, repeated captions and incomplete sentences. This is a local heuristic, strongest in English. Select **Edit as question** to recover a skipped caption.
2. After a suggestion appears, enter your own version in **My answer**. For microphone dictation, stop live question captions first or use the Gemini tab clips option. Question capture and reply dictation are separate controls. This does not identify individual speakers sharing one audio source.
3. In **Review**, edit any reply and select **Get feedback**. Gemini receives the most recent eight nonempty replies and matching questions, limited to 1,500 and 550 characters per entry respectively. Without replies, **Build plan** sends just the latest questions. Copilot suggestions are excluded. Only request a debrief for material you can share.
4. **Export** includes your replies, suggestions and current debrief. These stay in this tab until you clear or reload it. Your browser's speech service may process dictated audio while listening.

### Company and web questions

Set **Company** in the interview settings. Try “What do you know about this company?” and then “What about their competitors?” If the company is missing, enter it in the prompt and select **Save and answer**. Use a full company name or include a location for ambiguous names.

**Web search** starts on **Auto** for company and current questions. **All public questions** allows lookup for general topics too. Use **Off** for private practice. The search request includes the public question, its topic or company, the date and language and length preferences. It excludes uploaded files, screenshots, the style sample and private chat history. Filters are best effort, so keep confidential information out of search questions.

Search runs separately on Gemini 2.5 Flash-Lite where the project has access and free grounding quota. Hydrogen does not receive a search tool. No separate search key is needed. If Google returns no links for a general company overview, the server may look up the public company name on Wikipedia and label the resulting source. Time-sensitive questions skip this fallback. A direct CEO question can use a referenced Wikidata appointment with no recorded end date. For recent product updates, the app can check public posts from Microsoft Azure, Google AI, AWS and OpenAI. It links directly to the publisher. For common JavaScript release questions, the app checks the Node.js release index or the npm registry before trying general web search. Links from the provider appear with the answer, in Review and in exports. If no usable web source comes back, the app keeps your question available for retry. Regular questions can still use streaming answers. **Go deeper**, **Make that shorter** and **Ask me a follow-up** adapt the conversation.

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

With no provider keys, the local server can answer some common questions using its built-in library. Indexing and semantic search need a working embedding provider. To enable them, copy [.env.example](.env.example) to `.env` at the repository root, set a free-tier Gemini key and restart the server. Keep keys on the server.

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Use a Google project on the free tier with billing disabled. The server selects one key at startup. If the primary is missing or malformed, it checks `GEMINI_API_KEY_SECONDARY` and numbered entries in order. Quota errors never switch projects. |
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

Use audio only with everyone's permission and where assistance is allowed. On the website, microphone dictation uses browser speech recognition, which may rely on an external service. For tab audio, use HTTPS or localhost, select a tab and enable audio sharing. Supported desktop Chromium browsers (135+) can use the browser speech service with the selected tab's audio track. When live tab recognition is unavailable or you select the clips option, the [capture module](client/src/lib/capture.js) sends short audio clips through the server to Gemini. Browser support and network speed affect latency. Tab video is not sent with the audio. Attach or capture a screenshot separately and explicitly submit it with Answer or Enter.

Confirm your project tier in Google AI Studio. The server cannot check billing from a key. [Model availability and free quotas](https://aistudio.google.com/docs/pricing) can change. Google’s [unpaid service terms](https://aistudio.google.com/docs/terms) restrict submitting personal, sensitive or confidential information. Use fictional or redacted material for practice. Configured providers can receive questions, document text, retrieved passages and images. Server-side session IDs separate working sets. The HTTP API accepts a client-supplied session ID, so this mechanism alone cannot authenticate a user.

The default index lives in memory. Disconnecting a socket clears its document scope. Standalone HTTP sessions have no socket disconnect event. Remove a document with `DELETE /api/rag/documents/:docId` using its original session ID. Setting `RAG_VECTOR_STORE_PATH` writes snapshots to disk that can include document text and vectors.

## Tests

Run these from the repository root. The live system checks are separate and can use provider quota.

| Command | What it exercises |
| --- | --- |
| `npm run test:unit` | [Provider validation, errors and retries](tests/ai_engine.test.js) |
| `npm run test:rag` | [Chunking, ranking, citations, document lifecycle and fallback behavior](tests/rag_engine.test.js) |
| `npm run test:isolation` | [Two simultaneous clients and their session state](tests/isolation_two_client.js) |
| `node --test desktop/voice.test.cjs` | [Desktop voice cancellation and late responses](desktop/voice.test.cjs) |
| `npm run test:studio` | [Follow-ups, audio, dictation and practice fallbacks](tests/studio.test.js) |
| `npm run test:all` | The four suites above |
| `npm run test:system` | [End-to-end checks](tests/system_verify.js) for server health, document upload, retrieval, the socket connection and interview workflows |

[MIT license](https://opensource.org/licenses/MIT)
