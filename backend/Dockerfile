FROM python:3.13-slim
WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home app && mkdir /data && chown app /data
COPY backend ./backend
COPY connector ./connector
ENV TRADELAB_DEMO_DB=/data/tradelab-demo.sqlite3
USER app
EXPOSE 8010
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8010"]
