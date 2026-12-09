// Transcription de la parole (Whisper) dans le navigateur, sans serveur.
// Le modèle est téléchargé une seule fois, puis gardé en cache sur l'appareil.
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1/dist/transformers.min.js";

env.allowLocalModels = false;
let asr = null, loaded = null;

self.onmessage = async ({ data }) => {
  const { id, audio, model } = data;
  try {
    if (!asr || loaded !== model) {
      asr = await pipeline("automatic-speech-recognition", model, {
        dtype: { encoder_model: "fp32", decoder_model_merged: "q4" },
        device: "wasm",
        progress_callback: (p) => { if (p.status === "progress") self.postMessage({ id, type: "dl", file: p.file, loaded: p.loaded, total: p.total }); },
      });
      loaded = model;
    }
    self.postMessage({ id, type: "run" });
    const out = await asr(audio, { language: "french", task: "transcribe", chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
    self.postMessage({ id, type: "done", text: out.text, chunks: (out.chunks || []).map((c) => ({ t: c.timestamp, text: c.text })) });
  } catch (e) {
    self.postMessage({ id, type: "error", msg: String(e && e.message || e) });
  }
};
