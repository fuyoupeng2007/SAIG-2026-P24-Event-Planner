# 第 24 题 · 文化活动策划和报名助手

主办方可在同一工作台策划活动、制作海报、管理报名与签到、整理活动小结。

使用 Node 22.12 或更新版本。在 backend/email24 运行 npm ci 安装邮件组件，在 frontend 运行 npm ci 和 npm run dev，访问 http://127.0.0.1:3005/events 。

如需本机数据库，在项目根目录运行 python -m pip install -r backend/requirements.txt，再运行 python -m uvicorn backend.main:app --host 127.0.0.1 --port 8005。

本机图片分析及文字生成请按 backend/vision24/README.md 配置第三方模型。仓库不包含模型权重、邮件凭据和报名数据。邮件发送需要自行配置。共享后端仅供本机运行。
