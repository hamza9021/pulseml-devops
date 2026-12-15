# PulseML — Minimalist MERN + Continuous ML Pipeline

A minimalist full-stack MERN application paired with a Python FastAPI + scikit-learn sentiment inference & continuous retraining service.

## Architecture
- **Frontend (`frontend/`)**: React + Vite SPA served via Nginx (reverse-proxies `/api` and `/health` to Express).
- **Backend (`backend/`)**: Node.js + Express + Mongoose (JWT auth, prediction logging, feedback collection, ML pipeline orchestration).
- **ML Service (`ml-service/`)**: Python FastAPI + scikit-learn (`TfidfVectorizer` + `LogisticRegression`) with versioned model artifacts, accuracy quality gating, and hot-reload retraining.
- **Database (`mongo`)**: MongoDB storing users, predictions, ground-truth feedback labels, and model run history.

## DevOps Deployment Instructions (Self-Managed)

### 1. Local Containerized Run
```bash
cp .env.example .env
# Edit .env and set a strong JWT_SECRET
docker compose up --build -d
docker compose ps
```
Open `http://localhost` in your browser.

### 2. Cloud Deployment Strategy
1. **Managed Database**: Provision MongoDB Atlas (free M0 tier) and copy the connection string into `MONGO_URI`.
2. **Container Registry**: Tag and push `ml-service`, `backend`, and `frontend` images to Docker Hub or GitHub Container Registry (`ghcr.io`).
3. **Cloud Host**:
   - **Option A (VM / EC2 / DigitalOcean Droplet)**: Install Docker + Docker Compose, pull images, set `.env`, put Caddy or Nginx + Certbot in front for HTTPS.
   - **Option B (PaaS / ECS / Cloud Run / Render)**: Deploy `ml-service` as a private internal service, `backend` with `ML_SERVICE_URL` pointing to it, and `frontend` as a static site or Nginx container.
4. **CI/CD & Continuous ML Pipeline (GitHub Actions)**:
   - On push to `main`: run `backend` (`npm test`), `ml-service` (`pytest`), and `frontend` (`npm run build`), then build & push Docker images and trigger deployment.
   - On a schedule (`cron: '0 2 * * *'`) or manual trigger: run `ml-service/train.py` against `MONGO_URI` (or call `POST /api/ml/retrain` with a service token) to retrain on newly labeled MongoDB feedback, enforce the `ML_MIN_ACCURACY` quality gate, and hot-reload the promoted model.
