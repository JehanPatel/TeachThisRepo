@echo off
title TeachThisRepo
echo Starting TeachThisRepo (server + web)...
echo.
if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 exit /b 1
)
call npm run dev
