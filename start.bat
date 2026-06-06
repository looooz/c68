@echo off
chcp 65001 >nul
echo ========================================
echo   正则表达式在线测试工具 - 启动中...
echo ========================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [错误] 未找到 Python，请先安装 Python 3.8+
    pause
    exit /b 1
)

if not exist "venv" (
    echo [1/3] 创建虚拟环境...
    python -m venv venv
)

echo [2/3] 安装依赖...
call venv\Scripts\activate.bat
pip install -r requirements.txt -q

echo [3/3] 启动服务器...
echo.
echo 服务启动成功！请访问: http://localhost:5000
echo 按 Ctrl+C 停止服务器
echo.

python app.py
