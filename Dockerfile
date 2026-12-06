FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY cli ./cli
RUN mkdir -p /app/data
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3847
EXPOSE 3847
CMD ["node", "src/server.js"]
