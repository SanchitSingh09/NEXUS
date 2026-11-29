"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import type { SubmissionAssetSummary } from "./MultimodalInputFoundation";
import { getAudioLimits, type InputMethod } from "@/lib/submissions/types";

type RecordingState = "idle" | "recording" | "paused" | "stopped" | "processing" | "completed" | "failed";

type TranscriptSegment = {
  segment_id: string;
  speaker_label?: string | null;
  time_range?: string | null;
  text: string;
  uncertain: boolean;
};

type AudioTranscriptionResult = {
  transcription_status: "success" | "partial" | "silent_audio" | "unintelligible" | "failed";
  asset_id: string;
  language_code: string;
  language_name: string;
  verbatim_transcript: string;
  readable_transcript: string;
  segments: TranscriptSegment[];
  uncertain_segments: string[];
  unintelligible_segments: string[];
  audio_quality_warnings: string[];
  processing_warnings: string[];
};

type AudioProcessResponse = {
  submission_id: string;
  asset_id: string;
  transcription_version: string;
  duration_seconds?: number | null;
  sample_rate?: number | null;
  channels?: number | null;
  estimated_audio_tokens: number;
  transcription: AudioTranscriptionResult;
  meta: {
    model?: string;
    tokens_in?: number;
    tokens_out?: number;
    latency_ms?: number;
    cache_hit?: boolean;
  };
};

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

export function VoiceChallengeWorkspace({
  submissionId,
  assets,
  onAssetsChange,
  ensureDraftSubmission,
  onConfirmTranscription,
}: {
  submissionId: string | null;
  assets: SubmissionAssetSummary[];
  onAssetsChange: React.Dispatch<React.SetStateAction<SubmissionAssetSummary[]>>;
  ensureDraftSubmission: (method: InputMethod) => Promise<string>;
  onConfirmTranscription?: (confirmedText: string, runAiAnalysis: boolean) => void;
}) {
  const limits = useMemo(() => getAudioLimits(), []);
  const voiceAssets = useMemo(() => assets.filter((a) => a.inputCategory === "voice"), [assets]);
  const activeVoiceAsset = voiceAssets[0] || null;

  const [recState, setRecState] = useState<RecordingState>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [localBlob, setLocalBlob] = useState<Blob | null>(null);
  const [localMime, setLocalMime] = useState<string>("audio/webm");

  const [result, setResult] = useState<AudioProcessResponse | null>(null);
  const [transcriptTab, setTranscriptTab] = useState<"readable" | "verbatim">("readable");
  const [editableTranscript, setEditableTranscript] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [improvedDraft, setImprovedDraft] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);
  const [confirmedBanner, setConfirmedBanner] = useState(false);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playerTime, setPlayerTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Recording refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopMediaTracks = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  useEffect(() => {
    const onUnload = () => stopMediaTracks();
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bufferLen = analyser.fftSize;
    const data = new Uint8Array(bufferLen);

    const render = () => {
      if (!analyserRef.current) return;
      analyser.getByteTimeDomainData(data);
      ctx.fillStyle = "#090d1a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = "#a78bfa";
      ctx.beginPath();
      const slice = canvas.width / bufferLen;
      let x = 0;
      for (let i = 0; i < bufferLen; i++) {
        const v = data[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += slice;
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
      rafRef.current = requestAnimationFrame(render);
    };
    rafRef.current = requestAnimationFrame(render);
  }, []);

  const startRecording = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmedBanner(false);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecState("failed");
      setErrorMsg("Your browser does not support microphone recording. Please use Upload Audio instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mime = pickSupportedRecorderMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      setLocalMime(recorder.mimeType || mime || "audio/webm");

      // Setup real AnalyserNode for live audio waveform
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const actx = new AudioCtx();
        const source = actx.createMediaStreamSource(stream);
        const analyser = actx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = actx;
        analyserRef.current = analyser;
        drawWaveform();
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stopMediaTracks();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mime || "audio/webm" });
        if (blob.size === 0) {
          setRecState("failed");
          setErrorMsg("Recorded audio was empty. Please check your microphone and try again.");
          return;
        }
        if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
        const url = URL.createObjectURL(blob);
        setLocalBlob(blob);
        setLocalPreviewUrl(url);
        setRecState("stopped");
      };

      recorder.onerror = () => {
        stopMediaTracks();
        setRecState("failed");
        setErrorMsg("Recording was interrupted by a device error.");
      };

      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (recorder.state === "recording" || recorder.state === "paused") {
            recorder.stop();
            setInfoMsg("Microphone disconnected; partial recording was saved for review.");
          }
        };
      });

      setElapsedSec(0);
      recorder.start(500);
      setRecState("recording");

      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= limits.maxAudioSeconds) {
            if (recorderRef.current && recorderRef.current.state !== "inactive") {
              recorderRef.current.stop();
            }
            setInfoMsg(
              `Reached maximum ${Math.round(limits.maxAudioSeconds / 60)}-minute recording limit. Recording stopped safely.`
            );
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopMediaTracks();
      setRecState("failed");
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setErrorMsg("Microphone permission was denied. Allow microphone access in your browser or use Upload Audio.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setErrorMsg("No microphone device was detected. Connect a microphone or upload an existing audio file.");
      } else {
        setErrorMsg("Could not initialize microphone recording. You can upload an audio file instead.");
      }
    }
  };

  const pauseRecording = () => {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.pause();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecState("paused");
    }
  };

  const resumeRecording = () => {
    if (recorderRef.current?.state === "paused") {
      recorderRef.current.resume();
      setRecState("recording");
      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= limits.maxAudioSeconds && recorderRef.current?.state !== "inactive") {
            recorderRef.current?.stop();
            setInfoMsg("Reached maximum recording limit. Recording stopped safely.");
          }
          return next;
        });
      }, 1000);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.ondataavailable = null;
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    stopMediaTracks();
    chunksRef.current = [];
    setElapsedSec(0);
    setRecState("idle");
  };

  const uploadAudioFile = async (fileOrBlob: File | Blob, filenameOverride?: string) => {
    setUploading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setResult(null);
    setImprovedDraft(null);
    setConfirmedBanner(false);

    try {
      const sid = submissionId || (await ensureDraftSubmission("voice"));
      const ext = localMime.includes("mp4") ? "m4a" : localMime.includes("ogg") ? "ogg" : "webm";
      const file =
        fileOrBlob instanceof File
          ? fileOrBlob
          : new File([fileOrBlob], filenameOverride || `voice-challenge-${Date.now()}.${ext}`, {
              type: localMime.split(";")[0] || "audio/webm",
            });

      const form = new FormData();
      form.append("file", file);
      form.append("inputCategory", "voice");
      const res = await apiClient.post<SubmissionAssetSummary>(`/submissions/${sid}/assets`, form);
      onAssetsChange((prev) => {
        if (prev.some((a) => a.id === res.data.id)) return prev;
        return [res.data, ...prev];
      });
      setInfoMsg(`Uploaded "${res.data.originalFilename}" securely. Ready for transcription.`);
      return { sid, assetId: res.data.id };
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Audio upload failed. Supported formats: WAV, MP3, OGG, WEBM, M4A, FLAC, AAC, AIFF (max 15 MB)."
      );
      return null;
    } finally {
      setUploading(false);
    }
  };

  const transcribeAudio = async (forceReprocess = false) => {
    setErrorMsg(null);
    setRecState("processing");

    try {
      let sid = submissionId;
      let targetAssetId = activeVoiceAsset?.id;

      if (!targetAssetId && localBlob) {
        const up = await uploadAudioFile(localBlob);
        if (!up) {
          setRecState("failed");
          return;
        }
        sid = up.sid;
        targetAssetId = up.assetId;
      }

      if (!sid || !targetAssetId) {
        setRecState("failed");
        setErrorMsg("Please record or upload an audio file first.");
        return;
      }

      const res = await apiClient.post<AudioProcessResponse>(`/submissions/${sid}/transcribe-audio`, {
        assetId: targetAssetId,
        forceReprocess,
      });
      setResult(res.data);

      const t = res.data.transcription;
      if (t.transcription_status === "silent_audio" || t.transcription_status === "unintelligible") {
        setRecState("failed");
        setErrorMsg(
          t.processing_warnings[0] ||
            t.audio_quality_warnings[0] ||
            "Speech could not be heard clearly. Your recording is preserved — try re-recording or uploading a clearer file."
        );
        return;
      }

      const initialText = t.readable_transcript || t.verbatim_transcript || "";
      setEditableTranscript(initialText);
      setRecState("completed");

      onAssetsChange((prev) =>
        prev.map((a) =>
          a.id === targetAssetId ? { ...a, processingStatus: "awaiting_user_review", processingError: null } : a
        )
      );
    } catch (err) {
      setRecState("failed");
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Transcription failed. Your original audio recording has been preserved — you can retry later."
      );
    }
  };

  const handleOrganizeDraft = async () => {
    if (!submissionId || !editableTranscript.trim()) return;
    setImproving(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ improved_description: string; uncertainty_notes: string[] }>(
        `/submissions/${submissionId}/improve-voice-description`,
        {
          transcript: editableTranscript,
          languageCode: result?.transcription.language_code || "en",
        }
      );
      setImprovedDraft(res.data.improved_description);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not organize draft; original transcript preserved.");
    } finally {
      setImproving(false);
    }
  };

  const handleDeleteAudio = async (assetId?: string) => {
    if (assetId && submissionId) {
      try {
        await apiClient.delete(`/submissions/${submissionId}/assets/${assetId}`);
        onAssetsChange((prev) => prev.filter((a) => a.id !== assetId));
      } catch {
        setErrorMsg("Could not delete audio attachment.");
        return;
      }
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(null);
    setLocalBlob(null);
    setResult(null);
    setEditableTranscript("");
    setImprovedDraft(null);
    setRecState("idle");
  };

  const audioPlaybackSrc =
    localPreviewUrl ||
    (submissionId && activeVoiceAsset ? `/api/v1/submissions/${submissionId}/assets/${activeVoiceAsset.id}?inline=1` : null);

  return (
    <div className="space-y-4">
      {/* Header & Supporting Description */}
      <div className="p-3.5 rounded-xl bg-slate-950/70 border border-indigo-500/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-violet-300" aria-hidden="true" />
            <span className="text-xs font-semibold text-white">Describe Your Challenge by Voice</span>
            <StatusBadge label={recState} variant={recState === "failed" ? "danger" : recState === "completed" ? "success" : "info"} />
          </div>
          <span className="text-[11px] text-slate-400">
            Max {Math.round(limits.maxAudioSeconds / 60)} min · ~1,920 Gemini tokens/min
          </span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Have an idea or a problem you would like to bring to NEXUS Match? Simply explain it in your own words. We
          will transcribe your recording so you can review and submit your challenge.
        </p>
        <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-slate-800">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Privacy Notice: Recordings are processed by Google Gemini when you click Transcribe. Avoid speaking sensitive
            personal identifiers or confidential discussions. You can cancel before transmitting.
          </span>
        </div>
      </div>

      {/* Primary Actions: Record Voice & Upload Audio */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Record Voice Card */}
        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-violet-300" /> Record Voice
            </span>
            <span className="font-mono text-xs text-slate-300" aria-live="polite">
              {formatTimer(elapsedSec)} / {formatTimer(limits.maxAudioSeconds)}
            </span>
          </div>

          <canvas
            ref={canvasRef}
            width={360}
            height={56}
            aria-label="Live microphone waveform"
            className="w-full h-14 rounded-lg bg-[#090d1a] border border-slate-800"
          />

          <div className="flex flex-wrap items-center gap-2">
            {(recState === "idle" || recState === "failed" || recState === "stopped" || recState === "completed") && (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Mic className="w-3.5 h-3.5" />
                {recState === "stopped" || recState === "completed" ? "Re-record" : "Record Voice"}
              </button>
            )}
            {recState === "recording" && (
              <>
                <button
                  type="button"
                  onClick={pauseRecording}
                  className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Pause className="w-3.5 h-3.5" /> Pause
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" /> Stop
                </button>
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  Cancel
                </button>
              </>
            )}
            {recState === "paused" && (
              <>
                <button
                  type="button"
                  onClick={resumeRecording}
                  className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" /> Resume
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" /> Stop
                </button>
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>

        {/* Upload Audio Card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void uploadAudioFile(f);
          }}
          className={`p-4 rounded-xl border-2 border-dashed flex flex-col justify-between space-y-2.5 ${
            dragActive ? "border-violet-400 bg-violet-950/20" : "border-indigo-500/40 bg-slate-950/50"
          }`}
        >
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-indigo-300" /> Upload Audio
            </div>
            <p className="text-[11px] text-slate-400">
              Drag & drop or select an audio file (WAV, MP3, OGG, WEBM, M4A, FLAC, AAC, AIFF · max 15 MB).
            </p>
          </div>
          <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer w-fit">
            <Upload className="w-3.5 h-3.5" />
            {uploading ? "Uploading..." : activeVoiceAsset ? "Replace Audio" : "Browse Audio File"}
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.ogg,.webm,.m4a,.flac,.aac,.aiff"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void uploadAudioFile(f);
              }}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {infoMsg && (
        <div className="text-xs text-indigo-200 bg-indigo-950/50 border border-indigo-500/40 rounded-xl px-3 py-2">
          {infoMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl px-3 py-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Audio Playback & Transcribe Controls */}
      {audioPlaybackSrc && (
        <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-white flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-violet-300" />
              {activeVoiceAsset?.originalFilename || "Recorded Voice Note"}
            </span>
            <div className="flex items-center gap-2">
              {submissionId && activeVoiceAsset && (
                <a
                  href={`/api/v1/submissions/${submissionId}/assets/${activeVoiceAsset.id}?download=1`}
                  className="p-1 text-slate-300 hover:text-white"
                  aria-label="Download recording"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleDeleteAudio(activeVoiceAsset?.id)}
                className="p-1 text-slate-400 hover:text-rose-300"
                aria-label="Delete recording"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <audio
            ref={audioRef}
            src={audioPlaybackSrc}
            onTimeUpdate={() => setPlayerTime(audioRef.current?.currentTime || 0)}
            onLoadedMetadata={() => setPlayerDuration(audioRef.current?.duration || 0)}
            onEnded={() => setIsPlaying(false)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const el = audioRef.current;
                if (!el) return;
                if (isPlaying) {
                  el.pause();
                  setIsPlaying(false);
                } else {
                  void el.play();
                  setIsPlaying(true);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs inline-flex items-center gap-1.5"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? "Pause" : "Play"}
            </button>
            <input
              type="range"
              min={0}
              max={playerDuration || 1}
              step={0.1}
              value={playerTime}
              aria-label="Seek audio position"
              onChange={(e) => {
                const t = Number(e.target.value);
                setPlayerTime(t);
                if (audioRef.current) audioRef.current.currentTime = t;
              }}
              className="flex-1 accent-violet-500"
            />
            <span className="font-mono text-[11px] text-slate-300">
              {formatTimer(playerTime)} / {formatTimer(playerDuration || elapsedSec)}
            </span>
            <select
              aria-label="Playback speed"
              value={playbackRate}
              onChange={(e) => {
                const r = Number(e.target.value);
                setPlaybackRate(r);
                if (audioRef.current) audioRef.current.playbackRate = r;
              }}
              className="rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200 px-1.5 py-1"
            >
              <option value={0.75}>0.75x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={recState === "processing" || uploading}
              onClick={() => void transcribeAudio(false)}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {recState === "processing" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {recState === "processing" ? "Transcribing Speech..." : "Transcribe Recording"}
            </button>
            {result && (
              <button
                type="button"
                disabled={recState === "processing"}
                onClick={() => void transcribeAudio(true)}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Transcription
              </button>
            )}
          </div>
        </div>
      )}

      {/* Transcript Review & Editor */}
      {result && (
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">Speech Transcript</span>
              <StatusBadge label={`${result.transcription.language_name} (${result.transcription.language_code})`} variant="info" />
              {result.estimated_audio_tokens > 0 && (
                <span className="text-[11px] text-slate-400">~{result.estimated_audio_tokens} audio tokens</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTranscriptTab("readable")}
                className={`px-2.5 py-1 rounded text-[11px] ${
                  transcriptTab === "readable" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                Readable
              </button>
              <button
                type="button"
                onClick={() => setTranscriptTab("verbatim")}
                className={`px-2.5 py-1 rounded text-[11px] ${
                  transcriptTab === "verbatim" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                Verbatim (Original)
              </button>
              <button
                type="button"
                onClick={() => setIsEditing((v) => !v)}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
              >
                {isEditing ? "Preview" : "Edit Transcript"}
              </button>
            </div>
          </div>

          {result.transcription.uncertain_segments.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Uncertain speech detected:</strong> {result.transcription.uncertain_segments.join("; ")}
              </div>
            </div>
          )}

          {transcriptTab === "verbatim" ? (
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
              {result.transcription.verbatim_transcript || "(No verbatim transcript)"}
            </div>
          ) : isEditing ? (
            <div className="space-y-1">
              <textarea
                value={editableTranscript}
                onChange={(e) => setEditableTranscript(e.target.value)}
                rows={6}
                aria-label="Editable speech transcript"
                className="w-full rounded-lg bg-slate-900 border border-indigo-500/50 p-2.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-violet-400"
              />
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>
                  {editableTranscript !== result.transcription.readable_transcript
                    ? "Corrected from original AI transcript"
                    : "Matches original AI transcript"}
                </span>
                <span>{editableTranscript.length} chars</span>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
              {editableTranscript || "(Empty transcript)"}
            </div>
          )}

          {improvedDraft && (
            <div className="p-3 rounded-lg bg-violet-950/30 border border-violet-500/40 space-y-2">
              <div className="text-[11px] font-semibold text-violet-200">
                Organized Challenge Draft (Optional — Original Transcript Unchanged)
              </div>
              <div className="text-xs text-slate-200 whitespace-pre-wrap">{improvedDraft}</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditableTranscript(improvedDraft);
                    setImprovedDraft(null);
                  }}
                  className="px-2.5 py-1 rounded bg-violet-600 text-white text-[11px]"
                >
                  Use This Draft
                </button>
                <button
                  type="button"
                  onClick={() => setImprovedDraft(null)}
                  className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={improving || !editableTranscript.trim()}
              onClick={() => void handleOrganizeDraft()}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {improving ? "Organizing..." : "Organize into Challenge Draft"}
            </button>
            <button
              type="button"
              disabled={!editableTranscript.trim()}
              onClick={() => {
                setConfirmedBanner(true);
                onConfirmTranscription?.(editableTranscript, false);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Confirm Transcript
            </button>
            <button
              type="button"
              disabled={!editableTranscript.trim()}
              onClick={() => {
                setConfirmedBanner(true);
                onConfirmTranscription?.(editableTranscript, true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Continue to Challenge Analysis
            </button>
          </div>
          {confirmedBanner && (
            <div className="text-[11px] text-emerald-300">
              Confirmed transcript applied to your challenge description below.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
