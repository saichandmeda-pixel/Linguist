import React, { useState, useRef, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { 
  Upload, 
  Settings, 
  Download, 
  Type as TypeIcon, 
  Palette, 
  Languages, 
  Trash2, 
  Plus, 
  Play, 
  Pause,
  Loader2,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Subtitle, SubtitleStyle, Language } from './types';
import { generateSubtitles } from './services/gemini';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [targetLanguage, setTargetLanguage] = useState<Language>('telugu');
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  
  const [style, setStyle] = useState<SubtitleStyle>({
    fontSize: 24,
    color: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    fontFamily: 'var(--font-telugu)',
    position: 10
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const fontMap: Record<Language, string> = {
      telugu: 'var(--font-telugu)',
      kannada: 'var(--font-kannada)',
      hindi: 'var(--font-hindi)',
      english: 'var(--font-english)',
      malayalam: 'var(--font-malayalam)',
      marathi: 'var(--font-marathi)',
      punjabi: 'var(--font-punjabi)',
      odia: 'var(--font-odia)',
      tamil: 'var(--font-tamil)'
    };
    setStyle(s => ({ ...s, fontFamily: fontMap[targetLanguage] }));
  }, [targetLanguage]);

  const onDrop = (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      setVideoFile(file);
      setVideoUrl(URL.createObjectURL(file));
      setSubtitles([]);
      setError(null);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'video/*': [] },
    multiple: false
  } as any);

  const handleGenerate = async () => {
    if (!videoFile) return;
    setIsProcessing(true);
    setError(null);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onload = () => {
          const base64 = (reader.result as string).split(',')[1];
          resolve(base64);
        };
      });
      reader.readAsDataURL(videoFile);
      const base64 = await base64Promise;
      
      const generated = await generateSubtitles(base64, videoFile.type, targetLanguage);
      setSubtitles(generated);
    } catch (err) {
      console.error(err);
      setError("Failed to generate subtitles. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const activeSubtitle = subtitles.find(
    s => currentTime >= s.start && currentTime <= s.end
  );

  const updateSubtitle = (id: string, updates: Partial<Subtitle>) => {
    setSubtitles(subs => subs.map(s => s.id === id ? { ...s, ...updates } : s));
  };

  const deleteSubtitle = (id: string) => {
    setSubtitles(subs => subs.filter(s => s.id !== id));
  };

  const addSubtitle = () => {
    const newSub: Subtitle = {
      id: `sub-${Date.now()}`,
      start: currentTime,
      end: currentTime + 2,
      text: "New Subtitle"
    };
    setSubtitles(subs => [...subs, newSub].sort((a, b) => a.start - b.start));
  };

  const handleDownloadVideo = async () => {
    if (!videoRef.current || !canvasRef.current || !videoUrl) return;
    
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    setIsProcessing(true);
    setExportProgress(0);
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    // Setup Audio Capture
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    await audioContext.resume();
    
    const source = audioContext.createMediaElementSource(video);
    const destination = audioContext.createMediaStreamDestination();
    
    // Create a gain node to control monitor volume (silent for user during export)
    const monitorGain = audioContext.createGain();
    monitorGain.gain.value = 0; 
    
    source.connect(destination);
    source.connect(monitorGain);
    monitorGain.connect(audioContext.destination);

    const videoStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...destination.stream.getAudioTracks()
    ]);

    // Use VP8 for faster encoding
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') 
      ? 'video/webm;codecs=vp8,opus' 
      : 'video/webm';

    const recorder = new MediaRecorder(combinedStream, { 
      mimeType,
      videoBitsPerSecond: 5000000
    });
    
    const chunks: Blob[] = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `subtitled_${videoFile?.name.split('.')[0] || 'video'}.webm`;
      a.click();
      setIsProcessing(false);
      setExportProgress(0);
      
      // Cleanup
      source.disconnect();
      monitorGain.disconnect();
      destination.disconnect();
      audioContext.close();
      video.muted = originalMuted;
    };

    const originalTime = video.currentTime;
    const originalMuted = video.muted;
    
    video.currentTime = 0;
    // We don't set video.muted = true here anymore because it mutes the AudioContext source.
    // Instead, we use monitorGain in the AudioContext to keep it silent for the user.

    const drawFrame = () => {
      if (video.paused || video.ended) return;
      
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      
      const currentSub = subtitles.find(s => video.currentTime >= s.start && video.currentTime <= s.end);
      if (currentSub) {
        const scale = canvas.width / 640;
        const fontSize = style.fontSize * scale;
        
        const fontNameMap: Record<string, string> = {
          'var(--font-telugu)': 'Anek Telugu',
          'var(--font-kannada)': 'Anek Kannada',
          'var(--font-hindi)': 'Anek Devanagari',
          'var(--font-marathi)': 'Anek Devanagari',
          'var(--font-malayalam)': 'Anek Malayalam',
          'var(--font-tamil)': 'Anek Tamil',
          'var(--font-odia)': 'Anek Odia',
          'var(--font-punjabi)': 'Anek Gurmukhi',
          'var(--font-english)': 'Inter'
        };
        
        const fontName = fontNameMap[style.fontFamily] || 'Inter';
        ctx.font = `${fontSize}px ${fontName}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        
        const text = currentSub.text;
        const padding = 10 * scale;
        const maxWidth = canvas.width * 0.8;
        const lineHeight = fontSize * 1.2;
        
        const words = text.split(' ');
        let line = '';
        const lines: string[] = [];

        for (let n = 0; n < words.length; n++) {
          const testLine = line + words[n] + ' ';
          const metrics = ctx.measureText(testLine);
          if (metrics.width > maxWidth && n > 0) {
            lines.push(line.trim());
            line = words[n] + ' ';
          } else {
            line = testLine;
          }
        }
        lines.push(line.trim());

        const totalHeight = lines.length * lineHeight;
        const x = canvas.width / 2;
        const y = canvas.height - (canvas.height * (style.position / 100));

        let maxLineWidth = 0;
        lines.forEach(l => {
          const w = ctx.measureText(l).width;
          if (w > maxLineWidth) maxLineWidth = w;
        });

        ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(
          x - maxLineWidth / 2 - padding,
          y - totalHeight - padding + (fontSize * 0.2),
          maxLineWidth + padding * 2,
          totalHeight + padding * 2
        );

        ctx.fillStyle = style.color;
        lines.forEach((l, i) => {
          ctx.fillText(l, x, y - (lines.length - 1 - i) * lineHeight);
        });
      }
      
      setExportProgress((video.currentTime / video.duration) * 100);
      
      if (!video.ended) {
        requestAnimationFrame(drawFrame);
      }
    };

    recorder.start();
    await video.play();
    drawFrame();

    video.onended = () => {
      recorder.stop();
      video.currentTime = originalTime;
      video.onended = null;
    };
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0a0a0a] text-white">
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between bg-black/50 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Languages className="text-white" size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Linguist</h1>
            <p className="text-xs text-zinc-400 font-medium uppercase tracking-widest">AI Subtitle Studio</p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <select 
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value as Language)}
            className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
          >
            <option value="telugu">Telugu</option>
            <option value="kannada">Kannada</option>
            <option value="hindi">Hindi</option>
            <option value="english">English</option>
            <option value="malayalam">Malayalam</option>
            <option value="marathi">Marathi</option>
            <option value="punjabi">Punjabi</option>
            <option value="odia">Odia</option>
            <option value="tamil">Tamil</option>
          </select>
          
          {videoUrl && (
            <button
              onClick={handleGenerate}
              disabled={isProcessing}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-lg shadow-indigo-500/20"
            >
              {isProcessing ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
              Generate AI Subs
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 flex flex-col p-6 gap-6 overflow-y-auto">
          {!videoUrl ? (
            <div 
              {...getRootProps()} 
              className={cn(
                "flex-1 border-2 border-dashed rounded-3xl flex flex-col items-center justify-center p-12 transition-all cursor-pointer",
                isDragActive ? "border-indigo-500 bg-indigo-500/5" : "border-white/10 hover:border-white/20 hover:bg-white/5"
              )}
            >
              <input {...getInputProps()} />
              <div className="w-20 h-20 bg-zinc-900 rounded-full flex items-center justify-center mb-6">
                <Upload className="text-zinc-400" size={32} />
              </div>
              <h2 className="text-2xl font-bold mb-2">Upload Video</h2>
              <p className="text-zinc-400 text-center max-w-md">
                Drag and drop your Hindi or English video file here. Gemini will automatically transcribe and translate it into your target language.
              </p>
            </div>
          ) : (
            <>
              <div className="video-container rounded-2xl shadow-2xl border border-white/10 group">
                <video 
                  ref={videoRef}
                  src={videoUrl}
                  className="w-full h-full object-contain"
                  onTimeUpdate={handleTimeUpdate}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                />
                
                <div 
                  className="subtitle-overlay"
                  style={{ bottom: `${style.position}%` }}
                >
                  <AnimatePresence mode="wait">
                    {activeSubtitle && (
                      <motion.div
                        key={activeSubtitle.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="subtitle-text"
                        style={{
                          fontSize: `${style.fontSize}px`,
                          color: style.color,
                          backgroundColor: style.backgroundColor,
                          fontFamily: style.fontFamily
                        }}
                      >
                        {activeSubtitle.text}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-6">
                  <button 
                    onClick={() => videoRef.current?.[isPlaying ? 'pause' : 'play']()}
                    className="w-16 h-16 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center hover:scale-110 transition-transform"
                  >
                    {isPlaying ? <Pause size={32} /> : <Play size={32} className="ml-1" />}
                  </button>
                </div>
              </div>

              <div className="bg-zinc-900/50 border border-white/10 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <Settings size={18} className="text-indigo-400" />
                  <h3 className="font-bold">Subtitle Styling</h3>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
                  <div className="space-y-3">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-2">
                      <TypeIcon size={14} /> Font Size
                    </label>
                    <input 
                      type="range" min="12" max="72" 
                      value={style.fontSize}
                      onChange={(e) => setStyle(s => ({ ...s, fontSize: parseInt(e.target.value) }))}
                      className="w-full accent-indigo-500"
                    />
                    <div className="text-right text-sm font-mono text-zinc-400">{style.fontSize}px</div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-2">
                      <Palette size={14} /> Text Color
                    </label>
                    <div className="flex items-center gap-3">
                      <input 
                        type="color" 
                        value={style.color}
                        onChange={(e) => setStyle(s => ({ ...s, color: e.target.value }))}
                        className="w-10 h-10 rounded-lg bg-transparent border-none cursor-pointer"
                      />
                      <span className="text-sm font-mono text-zinc-400 uppercase">{style.color}</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-2">
                      <Palette size={14} /> Background
                    </label>
                    <div className="flex items-center gap-3">
                      <input 
                        type="color" 
                        value={style.backgroundColor.startsWith('rgba') ? '#000000' : style.backgroundColor}
                        onChange={(e) => setStyle(s => ({ ...s, backgroundColor: e.target.value }))}
                        className="w-10 h-10 rounded-lg bg-transparent border-none cursor-pointer"
                      />
                      <select 
                        onChange={(e) => setStyle(s => ({ ...s, backgroundColor: e.target.value }))}
                        className="bg-zinc-800 border border-white/5 rounded-lg px-2 py-1 text-xs"
                      >
                        <option value="rgba(0,0,0,0.6)">Semi-Transparent</option>
                        <option value="rgba(0,0,0,0)">Transparent</option>
                        <option value="#000000">Solid Black</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-2">
                      <TypeIcon size={14} /> Font Family
                    </label>
                    <select 
                      value={style.fontFamily}
                      onChange={(e) => setStyle(s => ({ ...s, fontFamily: e.target.value }))}
                      className="w-full bg-zinc-800 border border-white/5 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    >
                      <option value="var(--font-telugu)">Anek Telugu</option>
                      <option value="var(--font-kannada)">Anek Kannada</option>
                      <option value="var(--font-hindi)">Anek Devanagari (Hindi)</option>
                      <option value="var(--font-marathi)">Anek Devanagari (Marathi)</option>
                      <option value="var(--font-malayalam)">Anek Malayalam</option>
                      <option value="var(--font-tamil)">Anek Tamil</option>
                      <option value="var(--font-odia)">Anek Odia</option>
                      <option value="var(--font-punjabi)">Anek Gurmukhi (Punjabi)</option>
                      <option value="var(--font-english)">Inter (English)</option>
                    </select>
                  </div>

                  <div className="space-y-3">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-2">
                      <Settings size={14} /> Position (Bottom %)
                    </label>
                    <input 
                      type="range" min="5" max="50" 
                      value={style.position}
                      onChange={(e) => setStyle(s => ({ ...s, position: parseInt(e.target.value) }))}
                      className="w-full accent-indigo-500"
                    />
                    <div className="text-right text-sm font-mono text-zinc-400">{style.position}%</div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="w-full lg:w-96 border-l border-white/10 flex flex-col bg-black/20 backdrop-blur-sm">
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <h3 className="font-bold flex items-center gap-2">
              <TypeIcon size={18} className="text-indigo-400" />
              Subtitles ({subtitles.length})
            </h3>
            <div className="flex gap-2">
              <button 
                onClick={addSubtitle}
                className="p-2 hover:bg-white/5 rounded-lg transition-colors text-zinc-400 hover:text-white"
                title="Add Subtitle"
              >
                <Plus size={18} />
              </button>
              <button 
                onClick={handleDownloadVideo}
                disabled={isProcessing || !videoUrl}
                className="p-2 hover:bg-white/5 rounded-lg transition-colors text-indigo-400 hover:text-indigo-300 disabled:opacity-50"
                title="Export Video"
              >
                <Download size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {subtitles.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-center p-8">
                <AlertCircle size={32} className="mb-4 opacity-20" />
                <p className="text-sm">No subtitles generated yet. Upload a video and click "Generate AI Subs".</p>
              </div>
            ) : (
              subtitles.map((sub) => (
                <div 
                  key={sub.id}
                  className={cn(
                    "p-4 rounded-xl border transition-all space-y-3",
                    activeSubtitle?.id === sub.id 
                      ? "bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/50" 
                      : "bg-zinc-900/50 border-white/5 hover:border-white/10"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[10px] text-zinc-500">
                      <input 
                        type="number" step="0.1"
                        value={sub.start}
                        onChange={(e) => updateSubtitle(sub.id, { start: parseFloat(e.target.value) })}
                        className="w-14 bg-black/30 border border-white/5 rounded px-1 py-0.5 focus:outline-none focus:border-indigo-500"
                      />
                      <span>→</span>
                      <input 
                        type="number" step="0.1"
                        value={sub.end}
                        onChange={(e) => updateSubtitle(sub.id, { end: parseFloat(e.target.value) })}
                        className="w-14 bg-black/30 border border-white/5 rounded px-1 py-0.5 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button 
                      onClick={() => deleteSubtitle(sub.id)}
                      className="text-zinc-600 hover:text-red-400 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <textarea 
                    value={sub.text}
                    onChange={(e) => updateSubtitle(sub.id, { text: e.target.value })}
                    className={cn(
                      "w-full bg-black/30 border border-white/5 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all resize-none",
                      targetLanguage === 'telugu' ? "font-telugu" : "font-kannada"
                    )}
                    rows={2}
                  />
                  <button 
                    onClick={() => {
                      if (videoRef.current) {
                        videoRef.current.currentTime = sub.start;
                        videoRef.current.play();
                      }
                    }}
                    className="text-[10px] uppercase tracking-widest font-bold text-zinc-500 hover:text-indigo-400 transition-colors flex items-center gap-1"
                  >
                    <Play size={10} /> Preview Segment
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </main>

      <canvas ref={canvasRef} className="hidden" />

      <AnimatePresence>
        {isProcessing && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex flex-col items-center justify-center p-6 text-center"
          >
            <div className="w-24 h-24 relative mb-8">
              <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full" />
              <div className="absolute inset-0 border-4 border-indigo-500 rounded-full border-t-transparent animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Languages className="text-indigo-500" size={32} />
              </div>
            </div>
            <h2 className="text-2xl font-bold mb-2">
              {exportProgress > 0 ? 'Exporting Video...' : 'Processing Your Video'}
            </h2>
            <p className="text-zinc-400 max-w-sm mb-8">
              {exportProgress > 0 
                ? 'We are burning the subtitles and audio into your file. Please keep this tab open.'
                : 'Gemini is analyzing the audio and generating perfect subtitles. This may take a minute.'}
            </p>

            {exportProgress > 0 && (
              <div className="w-full max-w-xs bg-white/10 h-2 rounded-full overflow-hidden">
                <motion.div 
                  className="bg-indigo-500 h-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${exportProgress}%` }}
                  transition={{ duration: 0.1 }}
                />
                <div className="mt-2 text-xs font-mono text-zinc-500">
                  {Math.round(exportProgress)}% Complete
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-red-500 text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 z-[110]"
          >
            <AlertCircle size={20} />
            <span className="font-medium">{error}</span>
            <button onClick={() => setError(null)} className="ml-4 hover:opacity-70">✕</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
