# Deploy ZENVEST to Render

1. Push this repository to your Git provider.
2. In Render, create a Blueprint from the repository (or create the web service manually from `render.yaml`).
3. Deploy. The Blueprint runs `npm install` and `npm start`, sets `NODE_ENV=production`, and mounts a persistent disk at `/var/data`.
4. No email provider or OTP configuration is required. ZENVEST uses direct email/password registration and login.

The Blueprint sets `ZENVEST_DB_PATH=/var/data/zenvest.db`. SQLite and WAL data must remain on the mounted disk; Render's filesystem outside the disk may be ephemeral and is not suitable for durable database storage. Moving/replacing the disk or mount point can make the database unavailable or appear to reset data.

## Push from this machine

Create a repository in GitHub, then run:

```powershell
git add .
git commit -m "Prepare ZENVEST for deployment"
git branch -M main
git remote add origin <YOUR_GITHUB_REPOSITORY_URL>
git push -u origin main
```

In Render: **New > Blueprint**, connect the GitHub repository, and select `render.yaml`. A persistent disk may require the applicable paid Render plan.

## Authentication

ZENVEST uses direct email/password authentication and does not require OTP or email delivery configuration.
