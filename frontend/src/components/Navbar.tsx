'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getCurrentUser, clearAuth, User } from '@/lib/api';
import { Play, ShieldAlert, LogOut } from 'lucide-react';

export default function Navbar() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    setUser(getCurrentUser());
  }, []);

  const handleSignOut = () => {
    clearAuth();
    setUser(null);
    router.push('/login');
  };

  return (
    <nav className="sticky top-0 z-50 glass-panel border-b border-white/5 py-4 px-6 md:px-12 flex justify-between items-center">
      <Link href="/" className="flex items-center space-x-2 text-2xl font-extrabold tracking-tight bg-gradient-to-r from-violet-500 to-cyan-400 bg-clip-text text-transparent transition hover:opacity-90">
        <Play className="w-6 h-6 text-violet-500 fill-violet-500 inline-block mr-1" />
        <span>OnePlace</span>
      </Link>

      <div className="flex items-center space-x-6">
        {user ? (
          <>
            <Link 
              href="/" 
              className="text-sm font-medium text-zinc-300 hover:text-white transition"
            >
              Episodes
            </Link>

            {user.role === 'admin' && (
              <Link 
                href="/admin" 
                className="flex items-center space-x-1.5 text-xs font-semibold bg-violet-600/10 text-violet-400 hover:bg-violet-600/20 px-3 py-1.5 rounded-full border border-violet-500/20 transition"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Admin Console</span>
              </Link>
            )}

            <div className="flex items-center space-x-4 border-l border-zinc-800 pl-6">
              <span className="hidden md:inline text-xs text-zinc-400">
                {user.email}
              </span>
              <button
                onClick={handleSignOut}
                className="flex items-center space-x-1 text-sm font-medium text-zinc-400 hover:text-rose-400 transition"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center space-x-4">
            <Link 
              href="/login" 
              className="text-sm font-medium text-zinc-300 hover:text-white transition"
            >
              Log In
            </Link>
            <Link 
              href="/register" 
              className="text-sm font-semibold bg-gradient-to-r from-violet-600 to-cyan-500 text-white px-4 py-2 rounded-lg hover:shadow-lg hover:shadow-violet-500/25 transition duration-300"
            >
              Register
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
