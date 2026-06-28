-- Users Table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'viewer', -- 'admin' or 'viewer'
    is_approved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert a default admin (password is 'admin123' - for hash we will handle in setup/seeding or code)
-- To simplify, we can add logic to register/auto-approve first admin, or seed one.

-- Episodes Table
CREATE TABLE IF NOT EXISTS episodes (
    id SERIAL PRIMARY KEY,
    episode_number INT UNIQUE NOT NULL, -- Range 500 to 1000
    title VARCHAR(255) NOT NULL,
    description TEXT,
    video_url VARCHAR(500) NOT NULL, -- URL pointing to the index.m3u8 file
    thumbnail_url VARCHAR(500),
    duration_seconds INT DEFAULT 1200, -- Default ~20 mins
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Watch Progress Table
CREATE TABLE IF NOT EXISTS watch_progress (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    episode_id INT REFERENCES episodes(id) ON DELETE CASCADE,
    progress_seconds INT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, episode_id)
);
