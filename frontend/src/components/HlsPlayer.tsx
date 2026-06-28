'use client';

import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { api } from '@/lib/api';
import { 
  Play, Pause, Volume2, VolumeX, Maximize, Minimize, 
  RotateCcw, RotateCw, Settings, SkipForward, Loader2 
} from 'lucide-react';

interface HlsPlayerProps {
  episodeId: number;
  episodeNumber: number;
  src: string;
  onAutoNext?: () => void;
  title: string;
}

export default function HlsPlayer({ episodeId, episodeNumber, src, onAutoNext, title }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isBuffering, setIsBuffering] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // AniSkip state
  interface SkipTimeResult {
    interval: {
      startTime: number;
      endTime: number;
    };
    skipType: 'op' | 'ed' | 'mixed-op' | 'mixed-ed' | 'recap';
    skipId: string;
    episodeLength: number;
  }

  const [skipTimes, setSkipTimes] = useState<SkipTimeResult[]>([]);
  const [autoSkipEnabled, setAutoSkipEnabled] = useState<boolean>(true);
  const [showSkipButton, setShowSkipButton] = useState<{ active: boolean; startTime: number; endTime: number; type: string } | null>(null);

  // Sync progress reference to avoid stale closure in timers
  const progressRef = useRef(0);
  progressRef.current = currentTime;

  // Initialize HLS / Native streaming
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    setIsBuffering(true);

    const isHlsUrl = src.includes('.m3u8');

    if (isHlsUrl && Hls.isSupported()) {
      hls = new Hls({
        maxMaxBufferLength: 30, // Limit buffer size to optimize memory
        enableWorker: true,
      });
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const localProgStr = localStorage.getItem(`episode_progress_${episodeId}`);
        const localProgress = localProgStr ? parseInt(localProgStr) : 0;

        if (localProgress > 0) {
          if (video.duration && localProgress < video.duration - 5) {
            video.currentTime = localProgress;
          } else if (!video.duration) {
            video.currentTime = localProgress;
          }
          setIsBuffering(false);
        } else {
          api.getProgress(episodeId).then(({ progressSeconds }) => {
            if (progressSeconds > 0 && progressSeconds < video.duration - 5) {
              video.currentTime = progressSeconds;
            }
            setIsBuffering(false);
          }).catch(() => {
            setIsBuffering(false);
          });
        }
      });

      hls.on(Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              console.error('Fatal network error encountered, trying to recover...');
              hls?.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              console.error('Fatal media error encountered, trying to recover...');
              hls?.recoverMediaError();
              break;
            default:
              console.error('Fatal error, cannot recover.');
              break;
          }
        }
      });
    } else {
      // Native MP4 streaming or native HLS support (Safari / iOS)
      video.src = src;
      const onLoadedMetadata = () => {
        const localProgStr = localStorage.getItem(`episode_progress_${episodeId}`);
        const localProgress = localProgStr ? parseInt(localProgStr) : 0;

        if (localProgress > 0) {
          if (localProgress < video.duration - 5) {
            video.currentTime = localProgress;
          }
          setIsBuffering(false);
        } else {
          api.getProgress(episodeId).then(({ progressSeconds }) => {
            if (progressSeconds > 0 && progressSeconds < video.duration - 5) {
              video.currentTime = progressSeconds;
            }
            setIsBuffering(false);
          }).catch(() => {
            setIsBuffering(false);
          });
        }
      };
      
      video.addEventListener('loadedmetadata', onLoadedMetadata);
      
      return () => {
        video.removeEventListener('loadedmetadata', onLoadedMetadata);
      };
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [src, episodeId]);

  // Load user auto-skip preference & fetch AniSkip timestamps
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedPreference = localStorage.getItem('autoSkipEnabled');
      if (savedPreference !== null) {
        setAutoSkipEnabled(savedPreference === 'true');
      }
    }

    const fetchSkipTimes = async () => {
      try {
        const response = await fetch(
          `https://api.aniskip.com/v2/skip-times/21/${episodeNumber}?types=op&types=ed&types=mixed-op&types=mixed-ed&types=recap&episodeLength=0`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.found && data.results) {
            setSkipTimes(data.results);
            console.log("AniSkip timestamps loaded:", data.results);
          }
        }
      } catch (err) {
        console.warn("Failed to fetch skip times from AniSkip:", err);
      }
    };

    if (episodeNumber) {
      fetchSkipTimes();
    }
  }, [episodeNumber]);

  // Periodic Watch progress saving in browser localStorage (Every 30 seconds)
  useEffect(() => {
    const interval = setInterval(() => {
      if (isPlaying && progressRef.current > 0) {
        const progressKey = `episode_progress_${episodeId}`;
        localStorage.setItem(progressKey, String(Math.floor(progressRef.current)));
      }
    }, 30000);

    return () => {
      clearInterval(interval);
      // Final progress sync on unmount (leaving page)
      if (progressRef.current > 0) {
        api.updateProgress(episodeId, Math.floor(progressRef.current)).catch(() => {});
      }
    };
  }, [episodeId, isPlaying]);

  // Handle Video Time updates
  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const current = videoRef.current.currentTime;
      setCurrentTime(current);

      // Check if current time is within any skip interval
      if (skipTimes.length > 0) {
        let activeInterval = null;
        for (const res of skipTimes) {
          const { startTime, endTime } = res.interval;
          if (current >= startTime && current < endTime - 0.5) {
            activeInterval = res;
            break;
          }
        }

        if (activeInterval) {
          const { interval: { startTime, endTime }, skipType } = activeInterval;
          if (autoSkipEnabled) {
            console.log(`Auto skipping ${skipType} from ${current} to ${endTime}`);
            videoRef.current.currentTime = endTime;
            setCurrentTime(endTime);
            setShowSkipButton(null);
          } else {
            setShowSkipButton({
              active: true,
              startTime,
              endTime,
              type: skipType === 'op' || skipType === 'mixed-op' ? 'Intro' : skipType === 'ed' || skipType === 'mixed-ed' ? 'Outro' : 'Recap'
            });
          }
        } else {
          setShowSkipButton(null);
        }
      } else {
        setShowSkipButton(null);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handlePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
      // Sync on pause
      const roundedTime = Math.floor(video.currentTime);
      localStorage.setItem(`episode_progress_${episodeId}`, String(roundedTime));
      api.updateProgress(episodeId, roundedTime).catch(() => {});
    } else {
      video.play().then(() => {
        setIsPlaying(true);
      }).catch(err => {
        console.error('Play request failed:', err);
      });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const newTime = parseFloat(e.target.value);
    video.currentTime = newTime;
    setCurrentTime(newTime);
    localStorage.setItem(`episode_progress_${episodeId}`, String(Math.floor(newTime)));
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const newVol = parseFloat(e.target.value);
    video.volume = newVol;
    setVolume(newVol);
    setIsMuted(newVol === 0);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMute = !isMuted;
    video.muted = nextMute;
    setIsMuted(nextMute);
  };

  const handleSpeedChange = (speed: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;
    setPlaybackSpeed(speed);
  };

  const toggleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;

    if (!document.fullscreenElement) {
      container.requestFullscreen().then(() => {
        setIsFullscreen(true);
      }).catch(err => {
        console.error('Error entering fullscreen:', err);
      });
    } else {
      document.exitFullscreen().then(() => {
        setIsFullscreen(false);
      });
    }
  };

  // Auto-next handler
  const handleEnded = () => {
    setIsPlaying(false);
    localStorage.removeItem(`episode_progress_${episodeId}`);
    api.updateProgress(episodeId, Math.floor(duration)).then(() => {
      if (onAutoNext) {
        onAutoNext();
      }
    });
  };

  // Auto hide controls
  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) {
        setShowControls(false);
      }
    }, 3000);
  };

  const formatTime = (timeInSecs: number) => {
    if (isNaN(timeInSecs)) return '0:00';
    const minutes = Math.floor(timeInSecs / 60);
    const seconds = Math.floor(timeInSecs % 60);
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      className="relative w-full aspect-video bg-zinc-950 rounded-2xl overflow-hidden shadow-2xl border border-white/5 group"
    >
      {/* Video element */}
      <video
        ref={videoRef}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onClick={handlePlayPause}
        className="w-full h-full object-contain cursor-pointer"
        playsInline
      />

      {/* Buffering Indicator */}
      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-30 pointer-events-none">
          <Loader2 className="w-12 h-12 text-violet-500 animate-spin" />
        </div>
      )}

      {/* Control Overlay */}
      <div 
        className={`absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/40 flex flex-col justify-between p-4 transition-opacity duration-300 z-20 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Title */}
        <div className="text-lg font-bold text-white tracking-wide truncate max-w-full drop-shadow-md">
          {title}
        </div>

        {/* Play/Pause Middle Icon (for click feedback / mobile) */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          {!isPlaying && !isBuffering && (
            <div className="bg-violet-600/90 p-4 rounded-full text-white shadow-xl shadow-violet-500/20 transform scale-100 group-hover:scale-110 transition duration-300 pointer-events-auto cursor-pointer" onClick={handlePlayPause}>
              <Play className="w-8 h-8 fill-white ml-0.5" />
            </div>
          )}
        </div>

        {/* Bottom controls */}
        <div className="space-y-4">
          {/* Progress / Timeline scrub */}
          <div className="flex items-center space-x-3">
            <span className="text-xs font-medium text-zinc-300 tabular-nums">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min="0"
              max={duration || 1}
              step="0.1"
              value={currentTime}
              onChange={handleSeek}
              className="w-full accent-violet-500 bg-zinc-700/80 rounded-lg appearance-none h-1.5 cursor-pointer hover:h-2 transition-all duration-150"
            />
            <span className="text-xs font-medium text-zinc-300 tabular-nums">
              {formatTime(duration)}
            </span>
          </div>

          {/* Control Buttons */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              {/* Skip 7s Backward */}
              <button
                onClick={() => {
                  if (videoRef.current) {
                    const newTime = Math.max(0, videoRef.current.currentTime - 7);
                    videoRef.current.currentTime = newTime;
                    setCurrentTime(newTime);
                  }
                }}
                className="text-zinc-300 hover:text-white hover:scale-105 transition cursor-pointer"
                title="Rewind 7 seconds"
              >
                <RotateCcw className="w-5 h-5" />
              </button>

              <button 
                onClick={handlePlayPause}
                className="text-white hover:text-violet-400 hover:scale-105 transition"
              >
                {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
              </button>

              {/* Skip 7s Forward */}
              <button
                onClick={() => {
                  if (videoRef.current) {
                    const newTime = Math.min(duration, videoRef.current.currentTime + 7);
                    videoRef.current.currentTime = newTime;
                    setCurrentTime(newTime);
                  }
                }}
                className="text-zinc-300 hover:text-white hover:scale-105 transition cursor-pointer"
                title="Forward 7 seconds"
              >
                <RotateCw className="w-5 h-5" />
              </button>

              {onAutoNext && (
                <button 
                  onClick={handleEnded}
                  className="text-zinc-300 hover:text-white transition"
                  title="Next Episode"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
              )}

              {/* Volume */}
              <div className="flex items-center space-x-2 group/volume">
                <button onClick={toggleMute} className="text-zinc-300 hover:text-white transition">
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-16 md:w-20 accent-violet-500 bg-zinc-700/50 rounded-lg appearance-none h-1 cursor-pointer transition-all duration-150"
                />
              </div>
            </div>

            <div className="flex items-center space-x-4">
              {/* Auto Skip Toggle Option */}
              <button
                onClick={() => {
                  const nextState = !autoSkipEnabled;
                  setAutoSkipEnabled(nextState);
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('autoSkipEnabled', String(nextState));
                  }
                }}
                className={`text-[10px] font-bold px-2.5 py-1 rounded-md border uppercase tracking-wider transition cursor-pointer shrink-0 ${
                  autoSkipEnabled 
                    ? 'bg-violet-600/20 border-violet-500/40 text-violet-300 hover:bg-violet-600/35 hover:text-white' 
                    : 'bg-zinc-800/80 border-white/5 text-zinc-400 hover:bg-zinc-700/80 hover:text-zinc-200'
                }`}
                title={autoSkipEnabled ? 'Auto Skip: Enabled' : 'Auto Skip: Disabled'}
              >
                Skip Intro/Outro: {autoSkipEnabled ? 'ON' : 'OFF'}
              </button>

              {/* Playback speed selection */}
              <div className="flex items-center space-x-1.5 text-xs text-zinc-400 bg-zinc-800/80 border border-white/5 rounded-md px-2 py-1">
                <Settings className="w-3.5 h-3.5" />
                <select
                  value={playbackSpeed}
                  onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
                  className="bg-transparent text-white outline-none cursor-pointer font-medium"
                >
                  <option value="0.5" className="bg-zinc-900 text-white">0.5x</option>
                  <option value="0.75" className="bg-zinc-900 text-white">0.75x</option>
                  <option value="1" className="bg-zinc-900 text-white">Normal</option>
                  <option value="1.25" className="bg-zinc-900 text-white">1.25x</option>
                  <option value="1.5" className="bg-zinc-900 text-white">1.5x</option>
                  <option value="2" className="bg-zinc-900 text-white">2.0x</option>
                </select>
              </div>

              {/* Fullscreen */}
              <button onClick={toggleFullscreen} className="text-zinc-300 hover:text-white transition">
                {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Manual Skip Button Overlay */}
      {showSkipButton?.active && (
        <button
          onClick={() => {
            if (videoRef.current) {
              videoRef.current.currentTime = showSkipButton.endTime;
              setCurrentTime(showSkipButton.endTime);
              setShowSkipButton(null);
            }
          }}
          className="absolute bottom-24 right-6 z-30 flex items-center space-x-2 bg-violet-600 hover:bg-violet-500 text-white font-bold px-4 py-2.5 rounded-xl shadow-lg border border-violet-400/20 hover:scale-105 transition active:scale-95 cursor-pointer"
        >
          <span>Skip {showSkipButton.type}</span>
          <SkipForward className="w-4 h-4 fill-white" />
        </button>
      )}
    </div>
  );
}
