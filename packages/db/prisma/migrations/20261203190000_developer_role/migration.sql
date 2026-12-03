-- Role for who builds and maintains the site: full access, not part of the restaurant team.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'DEVELOPER';
