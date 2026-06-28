import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('Error: DATABASE_URL is not set in the .env file.');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  ssl: connectionString.includes('neon.tech') ? { rejectUnauthorized: false } : undefined,
});

async function setupDatabase() {
  console.log('Connecting to database...');
  const client = await pool.connect();
  
  try {
    // 1. Read and execute schema.sql
    const schemaPath = path.join(__dirname, '../../schema.sql');
    console.log(`Reading schema from ${schemaPath}...`);
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    
    console.log('Creating tables...');
    await client.query(schemaSql);
    console.log('Tables created successfully.');

    // 2. Insert default admin credentials
    const adminEmail = 'admin@oneplace.com';
    const adminPassword = 'adminpassword123';

    // Check if admin already exists
    const checkAdmin = await client.query('SELECT id FROM users WHERE email = $1', [adminEmail]);
    
    if (checkAdmin.rows.length === 0) {
      console.log('Seeding default admin account...');
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      
      await client.query(
        `INSERT INTO users (email, password_hash, role, is_approved) 
         VALUES ($1, $2, 'admin', TRUE)`,
        [adminEmail, passwordHash]
      );
      console.log('Admin account seeded successfully.');
      console.log(`Email: ${adminEmail}`);
      console.log(`Password: ${adminPassword}`);
    } else {
      console.log('Admin account already exists.');
    }

  } catch (error) {
    console.error('Database setup failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

setupDatabase();
