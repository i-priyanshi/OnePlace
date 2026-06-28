'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getCurrentUser, Episode, User } from '@/lib/api';
import Navbar from '@/components/Navbar';
import { 
  Users, UploadCloud, Film, Trash2, Check, X, 
  Loader2, AlertCircle, Sparkles 
} from 'lucide-react';

export default function AdminPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  
  // State lists
  const [pendingUsers, setPendingUsers] = useState<any[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  
  // Upload form state
  const [episodeNumber, setEpisodeNumber] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  
  // UI states
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(''); // e.g. "Uploading...", "Transcoding HLS...", "Success"
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoadingData, setIsLoadingData] = useState(true);

  useEffect(() => {
    const user = getCurrentUser();
    if (!user) {
      router.push('/login');
      return;
    }
    if (user.role !== 'admin') {
      router.push('/');
      return;
    }
    setCurrentUser(user);

    fetchAdminData();
  }, [router]);

  const fetchAdminData = async () => {
    try {
      setIsLoadingData(true);
      const users = await api.getPendingUsers();
      setPendingUsers(users);

      const eps = await api.getEpisodes();
      setEpisodes(eps);
    } catch (err) {
      console.error('Error fetching admin data:', err);
    } finally {
      setIsLoadingData(false);
    }
  };

  // User approval handlers
  const handleApproveUser = async (userId: number) => {
    try {
      await api.approveUser(userId);
      setPendingUsers(prev => prev.filter(u => u.id !== userId));
      setSuccessMessage('User approved successfully.');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to approve user.');
    }
  };

  const handleRejectUser = async (userId: number) => {
    try {
      await api.rejectUser(userId);
      setPendingUsers(prev => prev.filter(u => u.id !== userId));
      setSuccessMessage('User registration rejected.');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to reject user.');
    }
  };

  // Episode deletion handler
  const handleDeleteEpisode = async (episodeId: number) => {
    if (!confirm('Are you sure you want to delete this episode? All streaming segments on Cloudflare R2 will be deleted.')) {
      return;
    }

    try {
      await api.deleteEpisode(episodeId);
      setEpisodes(prev => prev.filter(e => e.id !== episodeId));
      setSuccessMessage('Episode deleted successfully.');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to delete episode.');
    }
  };

  // Upload handler
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    
    if (!videoFile) {
      setErrorMessage('Please select a video file to upload.');
      return;
    }

    const epNum = parseInt(episodeNumber);
    if (isNaN(epNum) || epNum < 500 || epNum > 1000) {
      setErrorMessage('Episode number must be between 500 and 1000.');
      return;
    }

    setIsUploading(true);
    setUploadStatus('Uploading file to backend...');

    const formData = new FormData();
    formData.append('episode_number', episodeNumber);
    formData.append('title', title);
    formData.append('description', description);
    formData.append('video', videoFile);

    try {
      // Simulate/Show transcoding status after a brief moment (since server handles it synchronously)
      const transcodeTimer = setTimeout(() => {
        setUploadStatus('Transcoding MP4 into HLS segments & uploading to Cloudflare R2... (This might take a moment)');
      }, 3000);

      const response = await api.uploadEpisode(formData);
      clearTimeout(transcodeTimer);

      setSuccessMessage(response.message);
      
      // Clear form
      setEpisodeNumber('');
      setTitle('');
      setDescription('');
      setVideoFile(null);
      const fileInput = document.getElementById('videoFile') as HTMLInputElement;
      if (fileInput) fileInput.value = '';

      // Reload episode list
      fetchAdminData();
    } catch (err: any) {
      setErrorMessage(err.message || 'Video processing and upload failed.');
    } finally {
      setIsUploading(false);
      setUploadStatus('');
    }
  };

  if (isLoadingData && episodes.length === 0 && pendingUsers.length === 0) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-violet-500 animate-spin mb-4" />
        <span className="text-zinc-400 text-sm">Loading admin dashboard...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-20">
      <Navbar />

      <div className="max-w-7xl mx-auto px-6 md:px-12 mt-8 space-y-10">
        
        {/* Banner */}
        <div className="bg-gradient-to-r from-violet-900/40 via-fuchsia-950/20 to-cyan-950/40 border border-white/5 rounded-3xl p-8 relative overflow-hidden">
          <div className="relative z-10 space-y-2">
            <div className="inline-flex items-center space-x-1.5 bg-violet-500/10 border border-violet-500/20 px-3 py-1 rounded-full text-xs font-bold text-violet-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Admin Dashboard</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight">System Control Panel</h1>
            <p className="text-zinc-400 text-sm max-w-xl">
              Manage video catalog metadata, process local uploads into adaptive HLS streams, and authorize new user viewing requests.
            </p>
          </div>
        </div>

        {/* Global Notifications */}
        {successMessage && (
          <div className="p-4 bg-emerald-500/15 border border-emerald-500/20 text-emerald-400 rounded-2xl text-sm font-medium flex items-center space-x-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}
        {errorMessage && (
          <div className="p-4 bg-rose-500/15 border border-rose-500/20 text-rose-400 rounded-2xl text-sm font-medium flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left / Middle: Upload and Episodes */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Upload Video Section */}
            <div className="glass-panel rounded-2xl p-6 md:p-8 space-y-6">
              <h2 className="text-xl font-bold flex items-center space-x-2">
                <UploadCloud className="w-5 h-5 text-violet-400" />
                <span>Upload New Episode</span>
              </h2>

              <form onSubmit={handleUploadSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                      Episode Number (500 - 1000)
                    </label>
                    <input
                      type="number"
                      required
                      min="500"
                      max="1000"
                      value={episodeNumber}
                      onChange={(e) => setEpisodeNumber(e.target.value)}
                      placeholder="e.g. 501"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:border-violet-500 focus:outline-none transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                      Title
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Episode Title"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:border-violet-500 focus:outline-none transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Provide a brief summary of the episode..."
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:border-violet-500 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Video File (MP4)
                  </label>
                  <input
                    id="videoFile"
                    type="file"
                    required
                    accept="video/mp4"
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                    className="w-full bg-zinc-900 border border-dashed border-zinc-800 rounded-xl p-6 text-zinc-400 hover:border-zinc-700 transition cursor-pointer text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isUploading}
                  className="w-full flex items-center justify-center space-x-2 bg-gradient-to-r from-violet-600 to-cyan-500 text-white font-semibold py-3.5 rounded-xl hover:shadow-lg transition duration-300 disabled:opacity-50"
                >
                  {isUploading ? (
                    <div className="flex items-center space-x-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>{uploadStatus}</span>
                    </div>
                  ) : (
                    <>
                      <UploadCloud className="w-4 h-4" />
                      <span>Transcode & Upload Episode</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Uploaded Video Catalog */}
            <div className="glass-panel rounded-2xl p-6 md:p-8 space-y-6">
              <h2 className="text-xl font-bold flex items-center space-x-2">
                <Film className="w-5 h-5 text-violet-400" />
                <span>Uploaded Episodes ({episodes.length})</span>
              </h2>

              <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                {episodes.map((ep) => (
                  <div 
                    key={ep.id} 
                    className="flex items-center justify-between p-4 bg-zinc-900/50 border border-white/5 rounded-xl hover:border-zinc-800 transition"
                  >
                    <div>
                      <span className="text-[10px] font-bold text-violet-400 tracking-wider block uppercase">
                        EPISODE {ep.episode_number}
                      </span>
                      <h4 className="font-bold text-sm text-white mt-0.5">{ep.title}</h4>
                      <span className="text-[10px] text-zinc-500 truncate max-w-xs block mt-1">
                        {ep.video_url}
                      </span>
                    </div>

                    <button
                      onClick={() => handleDeleteEpisode(ep.id)}
                      className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                      title="Delete Episode"
                    >
                      <Trash2 className="w-4.5 h-4.5" />
                    </button>
                  </div>
                ))}

                {episodes.length === 0 && (
                  <div className="text-center py-12 text-zinc-500 text-sm">
                    No episodes uploaded yet. Add your first episode above!
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Right Column: Pending Approvals */}
          <div className="space-y-8">
            <div className="glass-panel rounded-2xl p-6 space-y-6 sticky top-28">
              <h2 className="text-lg font-bold flex items-center space-x-2">
                <Users className="w-5 h-5 text-violet-400" />
                <span>Pending Approvals ({pendingUsers.length})</span>
              </h2>

              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {pendingUsers.map((user) => (
                  <div 
                    key={user.id} 
                    className="p-4 bg-zinc-900/40 border border-white/5 rounded-xl flex flex-col justify-between gap-3"
                  >
                    <div>
                      <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider">
                        Viewer Request
                      </span>
                      <h4 className="font-bold text-sm text-zinc-200 mt-0.5 truncate" title={user.email}>
                        {user.email}
                      </h4>
                      <span className="text-[10px] text-zinc-500">
                        Joined {new Date(user.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex space-x-2 mt-1">
                      <button
                        onClick={() => handleApproveUser(user.id)}
                        className="flex-1 flex items-center justify-center space-x-1 bg-violet-600/10 hover:bg-violet-600 hover:text-white text-violet-400 text-xs font-semibold py-1.5 rounded-lg border border-violet-500/20 transition"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        onClick={() => handleRejectUser(user.id)}
                        className="flex items-center justify-center p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg border border-zinc-800 transition"
                        title="Reject signup"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {pendingUsers.length === 0 && (
                  <div className="text-center py-10 text-zinc-500 text-xs">
                    No pending registration requests.
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
