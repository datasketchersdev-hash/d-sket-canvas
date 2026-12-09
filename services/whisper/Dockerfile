# D-Sket Whisper STT Server
#
# CPU:  docker build -t d-sket-whisper .
#       docker run -p 9100:9100 -e WHISPER_DEVICE=cpu -e WHISPER_MODEL=base d-sket-whisper
#
# GPU:  docker build -f Dockerfile --build-arg BASE_IMAGE=nvidia/cuda:12.4.0-runtime-ubuntu22.04 -t d-sket-whisper-gpu .
#       docker run --gpus all -p 9100:9100 d-sket-whisper-gpu

ARG BASE_IMAGE=python:3.12-slim
FROM ${BASE_IMAGE}

# Python (CUDA 이미지 사용 시 별도 설치 필요)
RUN if ! command -v python3 &> /dev/null; then \
        apt-get update && apt-get install -y python3 python3-pip python3-venv && \
        ln -sf python3 /usr/bin/python; \
    fi

# ffmpeg (faster-whisper 오디오 디코딩에 필요)
RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py .
COPY web/ web/

ENV WHISPER_MODEL=large-v3-turbo
ENV WHISPER_DEVICE=cuda
ENV WHISPER_COMPUTE=float16
ENV WHISPER_PORT=9100

EXPOSE 9100

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:9100/health')" || exit 1

CMD ["python", "server.py"]
