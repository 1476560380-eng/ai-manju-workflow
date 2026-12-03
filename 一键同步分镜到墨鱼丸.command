#!/bin/zsh
set -e

APP_PATH="/Users/zhishu/Desktop/墨鱼丸工作台.app"
SYNC_SCRIPT="/Users/zhishu/Desktop/AI漫剧工作流/sync_to_yingchuang.mjs"

echo "========================================"
echo "  墨鱼丸工作台 · 一键同步分镜"
echo "========================================"

if pgrep -f "墨鱼丸工作台.app/Contents/MacOS/Electron" >/dev/null 2>&1; then
  echo "⏳ 正在退出墨鱼丸工作台以防止数据覆盖..."
  pkill -TERM -f "墨鱼丸工作台.app/Contents/MacOS/Electron" || true
  for i in {1..10}; do
    if ! pgrep -f "墨鱼丸工作台.app/Contents/MacOS/Electron" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
  if pgrep -f "墨鱼丸工作台.app/Contents/MacOS/Electron" >/dev/null 2>&1; then
    pkill -KILL -f "墨鱼丸工作台.app/Contents/MacOS/Electron" || true
    sleep 0.5
  fi
fi

echo "📦 正在同步 产出分镜/ 到墨鱼丸工作台..."
node "$SYNC_SCRIPT"

echo "🚀 正在重新打开墨鱼丸工作台..."
open -a "$APP_PATH"

echo ""
echo "✅ 同步完成！可关闭此窗口。"
