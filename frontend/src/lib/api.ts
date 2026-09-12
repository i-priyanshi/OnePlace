const API_BASE = typeof window !== 'undefined' 
  ? '/api'
  : process.env.NEXT_PUBLIC_API_URL || 'http://backend:4000/api';

export interface User {
  id: number;
  email: string;
  role: 'admin' | 'viewer';
}

export interface Episode {
  id: number;
  episode_number: number;
  title: string;
  description: string;
  video_url: string;
  thumbnail_url?: string;
  duration_seconds: number;
  created_at: string;
  progress_seconds?: number;
}

export interface ContinueWatching {
  episode_id: number;
  progress_seconds: number;
  updated_at: string;
  episode_number: number;
  title: string;
  description: string;
  video_url: string;
  duration_seconds: number;
  thumbnail_url?: string;
}

export const getAuthToken = () => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('token');
  }
  return null;
};

export const setAuthToken = (token: string) => {
  localStorage.setItem('token', token);
};

export const clearAuth = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
};

export const getCurrentUser = (): User | null => {
  if (typeof window !== 'undefined') {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        return JSON.parse(userStr);
      } catch {
        return null;
      }
    }
  }
  return null;
};

export const setCurrentUser = (user: User) => {
  localStorage.setItem('user', JSON.stringify(user));
};

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Set Content-Type default to application/json, except when uploading FormData (Multer)
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    
    // Automatically log out if the token is invalid or expired,
    // except for authentication routes (login/register) to prevent overriding credentials error feedback.
    if ((response.status === 401 || response.status === 403) && !endpoint.startsWith('/auth/')) {
      clearAuth();
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
        // Return a promise that never resolves to prevent throwing an error
        // and triggering a Next.js Developer Error overlay while the page redirects.
        return new Promise(() => {});
      }
    }
    
    throw new Error(errData.error || `HTTP error! Status: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export const api = {
  // Auth
  login: (data: { email: string; password?: string }) => 
    request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
    
  register: (data: { email: string; password?: string }) => 
    request<{ message: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Admin User Approvals
  getPendingUsers: () => 
    request<any[]>('/admin/pending-users'),

  approveUser: (userId: number) => 
    request<{ message: string }>(`/admin/approve/${userId}`, { method: 'POST' }),

  rejectUser: (userId: number) => 
    request<{ message: string }>(`/admin/reject/${userId}`, { method: 'DELETE' }),

  // Episodes
  getEpisodes: (search?: string) => 
    request<Episode[]>(`/episodes${search ? `?search=${encodeURIComponent(search)}` : ''}`),

  getEpisodeDetail: (id: string) => 
    request<Episode>(`/episodes/${id}`),

  uploadEpisode: (formData: FormData) => 
    request<{ message: string; episode: Episode }>('/episodes', {
      method: 'POST',
      body: formData,
    }),

  deleteEpisode: (id: number) => 
    request<{ message: string }>(`/episodes/${id}`, { method: 'DELETE' }),

  // Progress Tracking
  getContinueWatching: () => 
    request<ContinueWatching[]>('/episodes/continue-watching'),

  updateProgress: (episodeId: number, progressSeconds: number) => 
    request<{ success: boolean }>('/progress', {
      method: 'POST',
      body: JSON.stringify({ episodeId, progressSeconds }),
    }),

  getProgress: (episodeId: number) => 
    request<{ progressSeconds: number }>(`/progress/${episodeId}`),
};
