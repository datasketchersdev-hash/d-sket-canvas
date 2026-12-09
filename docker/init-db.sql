-- D-Sket Canvas - Database Initialization Script
-- This script runs on first container startup

-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Create schemas
CREATE SCHEMA IF NOT EXISTS canvas;

-- Grant privileges
GRANT ALL PRIVILEGES ON SCHEMA canvas TO CURRENT_USER;

-- Log initialization
DO $$
BEGIN
    RAISE NOTICE 'D-Sket Canvas database initialized successfully';
END $$;
