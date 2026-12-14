# Third-Party Licenses & Attributions

Fluovox is distributed under the **GNU General Public License v3.0** ([LICENSE](LICENSE)) and bundles or derives from the following open-source projects:

| Component | Version / Source | License | Usage in Fluovox |
| :--- | :--- | :--- | :--- |
| **Microsoft Cognitive Services Speech SDK for JavaScript** | `1.42.0` — https://github.com/microsoft/cognitive-services-speech-sdk-js | MIT License (© Microsoft Corporation) | `extension/vendor/azure-speech-sdk.min.js` — Azure Neural TTS synthesis & word-boundary timestamps |
| **Mozilla PDF.js** | `4.10.38` — https://github.com/mozilla/pdf.js | Apache License 2.0 (© Mozilla Foundation) | `extension/vendor/pdfjs/` — Built-in visual PDF workbook renderer & text extraction |
| **pdf-lib** | `1.17.1` — https://github.com/Hopding/pdf-lib | MIT License (© 2019 Andrew Dillon) | `extension/vendor/pdf-lib/` — 100% local offline filled-PDF export (text answers, checkmarks, highlights) |
| **ONNX Runtime Web** | `1.18.0` — https://github.com/microsoft/onnxruntime | MIT License (© Microsoft Corporation) | `extension/vendor/piper/ort*.wasm`, `ort.wasm.min.js` — Local in-browser neural inference |
| **Piper TTS Web / Piper WASM** | `@mintplex-labs/piper-tts-web@1.0.4`, `@diffusionstudio/piper-wasm@1.0.0` — https://github.com/Mintplex-Labs/piper-tts-web & https://github.com/rhasspy/piper-phonemize | MIT License | `extension/vendor/piper/piper-phonemize.js`, `piper_phonemize.wasm` — Phonemizer wrapper |
| **eSpeak NG** | Bundled inside `piper_phonemize.wasm` & `piper_phonemize.data` — https://github.com/espeak-ng/espeak-ng | GNU General Public License v3.0 (GPL-3.0) | Phonemization data for offline Piper neural voices |
| **FrequencyWords** | 2018 FR/EN frequency lists — https://github.com/hermitdave/FrequencyWords | MIT License (© 2016 Hermit Dave) | Source frequency ranking used to build `extension/shared/lexicon.json` |

---

## Optional Runtime Voice Model Downloads

When the user enables **In-Browser Local AI**, voice models (`.onnx` and `.onnx.json`) are downloaded on demand from `https://huggingface.co/diffusionstudio/piper-voices` (originally from `rhasspy/piper-voices`, MIT / CC licenses per individual voice card).

## License Notices

- **MIT License:** Permission is hereby granted, free of charge, to any person obtaining a copy of the above MIT-licensed software and associated documentation files, to deal in the Software without restriction, subject to inclusion of copyright and permission notices.
- **Apache License 2.0 (PDF.js):** Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.
- **GNU General Public License v3.0 (eSpeak NG & Fluovox):** See the full text in [LICENSE](LICENSE). Source code for Fluovox is publicly available at https://github.com/alainmic/fluovox, and upstream source for `eSpeak NG` and `piper-phonemize` is linked above.
