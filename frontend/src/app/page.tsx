'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getCurrentUser, Episode, ContinueWatching } from '@/lib/api';
import Navbar from '@/components/Navbar';
import { Play, Search, Film, Calendar, Lock, ArrowRight, Video } from 'lucide-react';
import Link from 'next/link';

export default function HomePage() {
  const router = useRouter();
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [continueWatching, setContinueWatching] = useState<ContinueWatching[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Auth Guard
    if (!getCurrentUser()) {
      router.push('/login');
      return;
    }

    const fetchData = async () => {
      try {
        const epData = await api.getEpisodes();
        setEpisodes(epData);

        const cwData = await api.getContinueWatching();
        setContinueWatching(cwData);
      } catch (err) {
        console.error('Error fetching data:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [router]);

  // Generate slots from 500 to 1000
  const allEpisodeSlots = Array.from({ length: 501 }, (_, i) => 500 + i);

  // Map uploaded episodes by their episode_number
  const uploadedEpisodesMap = new Map<number, Episode>();
  episodes.forEach((ep) => {
    uploadedEpisodesMap.set(ep.episode_number, ep);
  });

  // Filter slots based on search query
  const filteredSlots = allEpisodeSlots.filter((num) => {
    if (!searchQuery) return true;
    
    // Check if matching episode number
    if (num.toString().includes(searchQuery)) return true;
    
    // Or check if matching uploaded title/desc
    const ep = uploadedEpisodesMap.get(num);
    if (ep) {
      return (
        ep.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ep.description.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    return false;
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center">
        <Film className="w-12 h-12 text-violet-500 animate-pulse mb-4" />
        <span className="text-zinc-400 text-sm font-medium">Loading OnePlace streaming...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-20">
      <Navbar />

      <div className="max-w-7xl mx-auto px-6 md:px-12 mt-8 space-y-12">
        {/* Continue Watching Section */}
        {continueWatching.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl md:text-2xl font-bold tracking-tight bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent flex items-center space-x-2">
              <Film className="w-5 h-5 text-violet-400" />
              <span>Continue Watching</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {continueWatching.map((item) => {
                const percentage = Math.round(
                  (item.progress_seconds / (item.duration_seconds || 1200)) * 100
                );
                return (
                  <Link
                    key={item.episode_id}
                    href={`/watch/${item.episode_id}`}
                    className="group relative flex flex-col bg-zinc-900/60 border border-white/5 rounded-2xl overflow-hidden hover:border-violet-500/35 transition duration-300"
                  >
                    <div className="aspect-video w-full bg-zinc-900 flex items-center justify-center relative overflow-hidden">
                      {item.thumbnail_url ? (
                        <img 
                          src={item.thumbnail_url} 
                          alt={item.title} 
                          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-violet-950/20 to-zinc-900 flex flex-col items-center justify-center p-4">
                          <Video className="w-8 h-8 text-zinc-700 group-hover:text-violet-500 transition duration-300" />
                          <span className="text-[10px] font-bold text-zinc-600 tracking-widest uppercase mt-2">
                            No Thumbnail
                          </span>
                        </div>
                      )}
                      
                      {/* Play Button Overlay */}
                      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition duration-300">
                        <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center transform scale-90 group-hover:scale-100 transition duration-300">
                          <Play className="w-5 h-5 text-white fill-white translate-x-0.5" />
                        </div>
                      </div>
                      
                      {/* Play Progress Bar */}
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-zinc-800 z-10">
                        <div 
                          className="h-full bg-gradient-to-r from-violet-500 to-cyan-400" 
                          style={{ width: `${Math.min(percentage, 100)}%` }}
                        />
                      </div>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <span className="text-xs font-semibold text-violet-400 tracking-wider">
                          EPISODE {item.episode_number}
                        </span>
                        <h3 className="font-bold text-white group-hover:text-violet-300 transition duration-200 mt-1 line-clamp-1">
                          {item.title}
                        </h3>
                      </div>
                      <span className="text-xs text-zinc-500 mt-3 block">
                        {percentage}% completed
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Hero search */}
        <section className="bg-gradient-to-b from-zinc-900/50 to-zinc-950 border border-white/5 rounded-3xl p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 max-w-xl text-center sm:text-left">
            <img 
              src="/luffy.jpg" 
              alt="Luffy" 
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-white/10 shadow-md shrink-0" 
            />
            <div className="space-y-3">
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight">
                Instant Streaming, <span className="bg-gradient-to-r from-violet-400 via-cyan-400 to-violet-500 bg-clip-text text-transparent">Zero Lag.</span>
              </h1>
              <p className="text-zinc-400 text-xs md:text-sm leading-relaxed">
                Explore and watch your collection of high-definition episodes, powered by state-of-the-art HLS streaming and secure cloud delivery.
              </p>
            </div>
          </div>

          {/* Search Box */}
          <div className="relative w-full max-w-md">
            <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
              <Search className="w-5 h-5 text-zinc-500" />
            </div>
            <input
              type="text"
              placeholder="Search episode number (500 - 1000) or title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl pl-12 pr-4 py-4 text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none transition shadow-inner"
            />
          </div>
        </section>

        {/* Episode List Section */}
        <section className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl md:text-2xl font-bold tracking-tight">
              Episodes List (500 - 1000)
            </h2>
            <span className="text-xs text-zinc-400 font-semibold bg-zinc-900 px-3 py-1.5 rounded-full border border-white/5">
              Showing {filteredSlots.length} items
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 xl:grid-cols-16 gap-3">
            {filteredSlots.map((num) => {
              const ep = uploadedEpisodesMap.get(num);

              if (ep) {
                const duration = ep.duration_seconds || 1200;
                const isCompleted = ep.progress_seconds !== undefined && ep.progress_seconds >= duration * 0.9;

                return (
                  <Link
                    key={ep.id}
                    href={`/watch/${ep.id}`}
                    title={`Episode ${num}: ${ep.title}${isCompleted ? ' (Completed)' : ''}`}
                    className={`flex items-center justify-center aspect-square rounded-xl font-bold transition duration-200 ${
                      isCompleted
                        ? 'bg-emerald-600/15 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-600 hover:text-white hover:border-emerald-500 hover:shadow-lg hover:shadow-emerald-500/40'
                        : 'bg-violet-600/10 border border-violet-500/30 text-violet-300 hover:bg-violet-600 hover:text-white hover:border-violet-500 hover:shadow-lg hover:shadow-violet-500/40'
                    }`}
                  >
                    {num}
                  </Link>
                );
              }

              // Locked / Coming soon slot
              return (
                <div
                  key={num}
                  title={`Episode ${num} (Coming Soon)`}
                  className="flex items-center justify-center aspect-square rounded-xl bg-zinc-950/40 border border-dashed border-zinc-800/80 text-zinc-700 font-semibold cursor-not-allowed"
                >
                  {num}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
