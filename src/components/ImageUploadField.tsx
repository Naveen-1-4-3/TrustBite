import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  compact?: boolean;
}

export function ImageUploadField({ label, value, onChange, compact = false }: ImageUploadFieldProps) {
  const { apiFetch } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [startingCamera, setStartingCamera] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, [stopStream]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      setError('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Live camera capture is not supported by this browser.');
        return;
      }

      stopStream();
      setStartingCamera(true);
      setCameraOpen(true);

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 960 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraOpen(false);
        setError('Camera access denied or no camera found. Enable camera permission to capture a live photo.');
      } finally {
        setStartingCamera(false);
      }
    },
    [stopStream]
  );

  // Re-attach stream whenever the video element mounts
  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const closeCamera = () => {
    stopStream();
    setCameraOpen(false);
  };

  const captureSnapshot = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Camera feed is still initializing. Please wait a moment and try again.');
      return;
    }

    const maxWidth = 1280;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not initialize capture canvas.');
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);

    closeCamera();
    setUploading(true);
    setError('');

    try {
      const res = await apiFetch('/api/staff/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || 'Could not save captured photo.');
        return;
      }
      onChange(data.url);
    } catch {
      setError('Network error while saving captured photo.');
    } finally {
      setUploading(false);
    }
  };

  const toggleFacing = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startCamera(next);
  };

  const viewfinder = cameraOpen && (
    <div
      className={
        compact
          ? 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs'
          : 'mt-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-950 overflow-hidden'
      }
      role={compact ? 'dialog' : undefined}
      aria-modal={compact ? 'true' : undefined}
      aria-label="Live Camera Capture"
    >
      <div
        className={
          compact
            ? 'w-full max-w-md rounded-xl border border-stone-700 bg-stone-950 overflow-hidden shadow-2xl'
            : ''
        }
      >
        <div className="flex items-center justify-between px-3 py-2 bg-stone-900 text-stone-200 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Camera className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
            Live Camera Capture Only
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFacing}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer"
              title="Switch camera"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Flip
            </button>
            <button
              type="button"
              onClick={closeCamera}
              aria-label="Close camera"
              className="p-1 rounded hover:bg-stone-800 text-stone-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="relative aspect-[4/3] bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {startingCamera && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Starting camera...</span>
            </div>
          )}
        </div>

        <div className="p-3 bg-stone-900 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeCamera}
            className="px-3 py-1.5 rounded-lg border border-stone-700 text-stone-300 hover:bg-stone-800 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={startingCamera}
            onClick={() => void captureSnapshot()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            Take Live Photo
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={compact ? 'inline-flex flex-col gap-1' : 'space-y-1.5'}>
      {!compact && (
        <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-300">
          {label}
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={uploading || cameraOpen}
          onClick={() => void startCamera(facingMode)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 font-medium cursor-pointer disabled:opacity-60 transition-colors ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-2 text-xs'
          }`}
        >
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>
            {uploading
              ? 'Saving...'
              : value
              ? compact
                ? 'Retake Photo'
                : 'Retake Live Photo'
              : compact
              ? label
              : 'Capture Live Photo'}
          </span>
        </button>

        {!compact && value && (
          <div className="flex items-center gap-2">
            <img
              src={value}
              alt="Captured preview"
              className="w-11 h-11 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
            />
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label="Remove captured photo"
              className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {viewfinder}

      {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
