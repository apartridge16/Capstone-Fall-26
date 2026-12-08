# Strength AI

Strength AI is a mobile strength-training application that uses machine learning and workout performance data to provide adaptive weight recommendations and help users improve their one-repetition maximum (1RM).

## 1. Prerequisites

Install Git, Node.js (with npm), Python 3.12, PostgreSQL, and Expo Go on your mobile device. Make sure PostgreSQL is running.

## 2. Download the project

Copy the HTTPS clone URL from the GitHub repository and run:

```bash
git clone <repository-url> Capstone-Fall-26
cd Capstone-Fall-26
```

Alternatively, download and extract the ZIP from GitHub and open a terminal in the extracted project directory.

If the repository uses Git LFS for the trained model, install Git LFS and run `git lfs pull` from the cloned repository.

## 3. Install dependencies

From the project root:

```bash
npm install
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m pip install numpy scikit-learn joblib
```

On Windows PowerShell, create and activate the environment with `py -3.12 -m venv .venv` and `.\.venv\Scripts\Activate.ps1` instead. If the requirements file contains `uvloop`, omit that dependency on Windows.

The trained model is included at `ml/strength_rf.joblib`. No model retraining or synthetic data generation is required. Use the same scikit-learn version used to train the included model if a version compatibility warning occurs.

## 4. Set up PostgreSQL

Connect to PostgreSQL using an administrator account, for example:

```bash
psql -U postgres -d postgres
```

Run the following SQL (replace the example password with your own):

```sql
CREATE ROLE strength_ai_user WITH LOGIN PASSWORD 'local_password';
CREATE DATABASE strength_ai OWNER strength_ai_user;
```

Exit with `\q`.

Create a file named `.env` inside the `backend` directory. Generate a local authentication secret:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Add the following to `backend/.env`, using your database password and generated secret:

```dotenv
DATABASE_URL=postgresql+psycopg://strength_ai_user:local_password@localhost:5432/strength_ai
JWT_SECRET_KEY=replace_with_generated_secret
```

## 5. Start the backend

From the project root with the Python environment activated:

```bash
cd backend
python create_tables.py
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Leave this terminal running. The backend can be checked at http://localhost:8000/docs.

## 6. Configure the frontend

Open `src/constants/api.ts` and set the API address to the local IP address of the computer running the backend. For example:

```typescript
export const API_URL = 'http://192.168.1.100:8000';
```

Replace the example IP address with your computer's actual local IP address. On macOS, `ipconfig getifaddr en0` may show the Wi-Fi address; on Windows, use `ipconfig`. The phone and computer must be on the same network, and the firewall must allow port 8000.

For an iOS simulator on the backend computer, use `http://localhost:8000`. For a standard Android Studio emulator, use `http://10.0.2.2:8000`.

## 7. Start the frontend

Open a second terminal in the project root:

```bash
npx expo start
```

Scan the QR code using the iPhone Camera app or Expo Go on Android. Use an Expo Go version compatible with the project's Expo SDK.

Create an account, sign in, and create a strength program to begin using the application. The local database starts empty.

## Running the application again

Ensure PostgreSQL is running. From the project root, start the backend in one terminal:

```bash
source .venv/bin/activate
cd backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Start the frontend in a second terminal from the project root:

```bash
npx expo start
```

Update the API address if your computer's local IP address changes.
