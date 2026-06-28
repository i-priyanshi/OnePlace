'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { api, getCurrentUser, Episode } from '@/lib/api';
import Navbar from '@/components/Navbar';
import HlsPlayer from '@/components/HlsPlayer';
import { ChevronLeft, Film, ArrowRight, Video } from 'lucide-react';
import Link from 'next/link';

export default function WatchPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [episode, setEpisode] = useState<Episode | null>(null);
  const [allEpisodes, setAllEpisodes] = useState<Episode[]>([]);
  const [nextEpisode, setNextEpisode] = useState<Episode | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!getCurrentUser()) {
      router.push('/login');
      return;
    }

    const loadEpisodeData = async () => {
      try {
        setIsLoading(true);
        setError('');

        const epDetail = await api.getEpisodeDetail(id);
        setEpisode(epDetail);

        const list = await api.getEpisodes();
        setAllEpisodes(list);

        // Find next episode in database (episode_number + 1)
        const next = list.find(e => e.episode_number === epDetail.episode_number + 1);
        if (next) {
          setNextEpisode(next);
        } else {
          setNextEpisode(null);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load episode.');
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadEpisodeData();
    }
  }, [id, router]);

  const handleAutoNext = () => {
    if (nextEpisode) {
      router.push(`/watch/${nextEpisode.id}`);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center">
        <Film className="w-12 h-12 text-violet-500 animate-spin mb-4" />
        <span className="text-zinc-400 text-sm">Loading player...</span>
      </div>
    );
  }

  if (error || !episode) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6">
        <div className="bg-rose-500/10 border border-rose-500/20 p-6 rounded-2xl max-w-md text-center space-y-4">
          <h2 className="text-xl font-bold text-rose-400">Oops, something went wrong</h2>
          <p className="text-zinc-400 text-sm leading-relaxed">{error || 'Episode could not be found.'}</p>
          <Link href="/" className="inline-flex items-center text-sm font-semibold text-violet-400 hover:text-violet-300 transition">
            <ChevronLeft className="w-4 h-4 mr-1" />
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-20">
      <Navbar />

      <div className="max-w-7xl mx-auto px-6 md:px-12 mt-6">
        {/* Back Link */}
        <Link href="/" className="inline-flex items-center text-sm text-zinc-400 hover:text-white mb-6 transition">
          <ChevronLeft className="w-4 h-4 mr-1" />
          Back to Episodes
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Video Stream Player */}
          <div className="lg:col-span-2 space-y-6">
            <HlsPlayer
              episodeId={episode.id}
              episodeNumber={episode.episode_number}
              src={episode.video_url}
              onAutoNext={nextEpisode ? handleAutoNext : undefined}
              title={`Episode ${episode.episode_number}: ${episode.title}`}
            />

            <div className="bg-zinc-900/40 border border-white/5 rounded-2xl p-6 md:p-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-violet-400 tracking-wider uppercase">
                    Episode {episode.episode_number}
                  </span>
                  <h1 className="text-2xl font-bold text-white mt-1">
                    {episode.title}
                  </h1>
                </div>
                {nextEpisode && (
                  <button 
                    onClick={handleAutoNext}
                    className="inline-flex items-center space-x-2 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold px-4 py-2 rounded-xl border border-white/5 transition"
                  >
                    <span>Next Episode</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <hr className="border-zinc-800/60" />

              <p className="text-zinc-300 text-sm md:text-base leading-relaxed">
                {episode.description || 'No description available for this episode.'}
              </p>
            </div>
          </div>

          {/* Right Sidebar: Other Uploaded Episodes */}
          <div className="space-y-6">
            <div className="bg-zinc-900/30 border border-white/5 rounded-2xl p-6">
              <h2 className="font-bold text-lg mb-4 flex items-center space-x-2">
                <Video className="w-4 h-4 text-violet-400" />
                <span>Uploaded Playlist</span>
              </h2>

              <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1">
                {allEpisodes.map((ep) => (
                  <Link
                    key={ep.id}
                    href={`/watch/${ep.id}`}
                    className={`flex items-center space-x-3 p-3 rounded-xl border transition-all duration-200 ${
                      ep.id === episode.id
                        ? 'bg-violet-600/10 border-violet-500/40 text-violet-400'
                        : 'bg-zinc-900/50 border-white/5 text-zinc-300 hover:bg-zinc-900/80 hover:text-white'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                      <Film className={`w-4 h-4 ${ep.id === episode.id ? 'text-violet-400' : 'text-zinc-500'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold block uppercase tracking-wider">
                        Episode {ep.episode_number}
                      </span>
                      <h4 className="font-bold text-sm truncate">{ep.title}</h4>
                    </div>
                  </Link>
                ))}

                {allEpisodes.length === 0 && (
                  <p className="text-zinc-500 text-xs text-center py-6">
                    No other episodes available.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
