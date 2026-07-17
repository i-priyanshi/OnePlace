import { Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { query } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret-key-12345';

export const register = async (req: AuthenticatedRequest, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    // Check if user already exists
    const existingUser = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'User with this email already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Cold start logic: If there are no users in DB, make this user approved Admin
    const userCountResult = await query('SELECT COUNT(*)::int as count FROM users');
    const userCount = userCountResult.rows[0].count;

    let role = 'viewer';
    let isApproved = false;

    if (userCount === 0) {
      role = 'admin';
      isApproved = true;
    }

    const newUser = await query(
      `INSERT INTO users (email, password_hash, role, is_approved) 
       VALUES ($1, $2, $3, $4) RETURNING id, email, role, is_approved`,
      [email, hashedPassword, role, isApproved]
    );

    return res.status(201).json({
      message: role === 'admin' 
        ? 'Admin account created and approved automatically.' 
        : 'Registration successful. Waiting for admin approval.',
      user: newUser.rows[0],
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const login = async (req: AuthenticatedRequest, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const result = await query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (!user.is_approved) {
      return res.status(403).json({ error: 'Account pending admin approval.' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

// Admin list pending viewers
export const listPendingUsers = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await query(
      'SELECT id, email, role, is_approved, created_at FROM users WHERE is_approved = FALSE ORDER BY created_at DESC'
    );
    return res.json(result.rows);
  } catch (error: any) {
    console.error('List pending users error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

// Admin approve user
export const approveUser = async (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.params;

  try {
    const result = await query(
      'UPDATE users SET is_approved = TRUE WHERE id = $1 RETURNING id, email, role, is_approved',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({
      message: 'User approved successfully',
      user: result.rows[0],
    });
  } catch (error: any) {
    console.error('Approve user error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

// Admin delete user / reject signup
export const rejectUser = async (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.params;

  try {
    const result = await query('DELETE FROM users WHERE id = $1 RETURNING id', [userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ message: 'User registration rejected/deleted.' });
  } catch (error: any) {
    console.error('Reject user error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};
