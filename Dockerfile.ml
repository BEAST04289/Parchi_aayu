# Local open-source Speech (faster-whisper) & OCR (RapidOCR) service container
FROM python:3.11-slim

WORKDIR /app

# ffmpeg + minimal system libs for audio decoding & OpenCV/ONNX
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    curl \
  && rm -rf /var/lib/apt/lists/*

COPY services/ml/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download open-source Whisper weights at image build time so `docker compose up` works offline/immediately
ARG WHISPER_MODEL=small
ENV WHISPER_MODEL=${WHISPER_MODEL}
ENV WHISPER_COMPUTE=int8
ENV ML_HOST=0.0.0.0
ENV ML_PORT=8765

RUN python -c "from faster_whisper import WhisperModel; WhisperModel('${WHISPER_MODEL}', device='cpu', compute_type='int8')"

COPY services/ml/server.py ./server.py

EXPOSE 8765

HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=20s \
  CMD curl -fsS http://127.0.0.1:8765/health || exit 1

CMD ["python", "server.py"]
