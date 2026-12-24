FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
EXPOSE 8000
CMD ["node", "server.js"]
