@echo off
cd /d "%~dp0"
start "" "http://127.0.0.1:3847"
node src/server.js
