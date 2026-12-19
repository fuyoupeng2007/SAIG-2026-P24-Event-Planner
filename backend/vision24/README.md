# 24 号活动工作台 · 本机模型部署

在主办方电脑打开 `http://127.0.0.1:3005/events`。照片主题由 CLIP 在 CPU 上识别，活动方案、追问答复和小结草稿由 Qwen3 在 CPU 上编写。小结读取作品的文字描述，只有视觉分析接收 JPEG 缩略图。推理无需云端密钥，模型缺失时请补齐下列文件。离线范围仅覆盖 `/event-local`，不包含工作台其他联网功能。

## 部署与复现

本机为 Windows 11 x64、CPython 3.14.3（`D:\Python\python.exe`）、pip 25.3。`requirements.txt` 锁定本机这两个模型使用的 Python 包及其依赖。视觉推理使用 numpy 2.5.1、Pillow 12.3.0 和 onnxruntime 1.31.1，重建标签另用 tokenizers 0.22.2。写作使用 llama-cpp-python 0.3.35，安装包标签为 `py3-none-win_amd64`，含 CPU 动态库。

以下步骤供新机器在工程根目录用 PowerShell 复现。已部署的机器可直接核对文件。请为推理单独建环境，避免与 `backend/requirements.txt` 的服务依赖版本冲突。

1. 按下表复制模型、配置和标签。若从上游准备文件，CLIP 的两个 ONNX 取自 `onnx/`，两个 JSON 取自仓库根目录，GGUF 取自量化仓库根目录。五个文件都直接放入 `backend/vision24/models/`。`labels.npz` 放在 `visual.py` 旁。
2. 先将适配 Windows x64 和 CPython 3.14 的全部依赖 wheel 放在 `work/vision24-wheels/`，包括已编译的 llama-cpp-python CPU 包。该目录需自行准备。按 [pip 本地安装说明](https://pip.pypa.io/en/stable/user_guide/#installing-from-local-packages)从本地安装。

```powershell
python.exe -m venv work\vision24-venv
$env:Path = "$(Resolve-Path work\vision24-venv\Scripts);$env:Path"
python.exe -m pip install --no-index --find-links=work\vision24-wheels -r backend\vision24\requirements.txt
python.exe -m pip check
(Get-Command python.exe).Source
```

3. 确认最后一行指向新环境。保持当前终端的 `PATH`，在前端依赖已就绪且端口空闲时，用 `npm --prefix frontend run dev` 启动工作台。`frontend/vite.config.ts` 在开发和预览模式加载 `local.mjs`。仅部署静态页面时没有这个接口。

## 本机文件清单

下表路径相对 `backend/vision24/`。字节数和 SHA-256 来自本机实际文件，可用 `Get-ChildItem backend\vision24\models\*,backend\vision24\labels.npz -File | Get-FileHash -Algorithm SHA256 | Format-List` 复核。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `models/vision_model_quantized.onnx` | 89117001 | `583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299` |
| `models/text_model_quantized.onnx` | 64504507 | `73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a` |
| `models/tokenizer.json` | 2224119 | `f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd` |
| `models/preprocessor_config.json` | 520 | `6f638fb9401a6d6296feff533ee7efe657b787c49f954f82f5906b36ef2a1b1f` |
| `models/Qwen3-1.7B-Q4_K_M.gguf` | 1107409472 | `b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897` |
| `labels.npz` | 279774 | `e29eed92f7718700a9ac3fc1b6b2fa0e32dac6d21b9f2dafda2880ceef14262f` |

- [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32) 使用 [固定版本 6b7c523703ae26e39be4b03774966f8571c7f523](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6b7c523703ae26e39be4b03774966f8571c7f523)。原始 CLIP 版权归 OpenAI 所有，© 2021 OpenAI，见 [MIT 许可](https://github.com/openai/CLIP/blob/main/LICENSE)。
- [unsloth/Qwen3-1.7B-GGUF](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF) 使用 [固定版本 d7f544eead698dbd1f15126ef60b45a1e1933222](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/tree/d7f544eead698dbd1f15126ef60b45a1e1933222) 的 Q4_K_M 量化版。原模型为 [Qwen 团队的 Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B)，许可为 [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)。

转交模型文件时请一并附上对应的完整许可、版权声明及上游提供的 NOTICE。

## 本机接口边界

`local.mjs` 只接收来自 `127.0.0.1` 的同源 `POST /event-local`。Host 必须为 `127.0.0.1:3005`，Origin 为 `http://127.0.0.1:3005`，请求头需含 `Sec-Fetch-Site: same-origin`、`X-Activity-Request: interactive` 和 `Content-Type: application/json`。不接受额外字段。文字会检查票号、入场凭证前缀、手机号、邮箱及尖括号，提交前仍需移除私人信息。

| `kind` | 请求字段及上限 | 成功响应中的 `result` |
| --- | --- | --- |
| `photos` | `photos` 为 1 至 12 个 JPEG 缩略图的纯 Base64 字符串，无数据网址前缀，每个最多 1600000 字符，长边最多 960 像素 | 按输入顺序返回主题、备选、色调、画幅、说明和复核标记 |
| `plan` | `brief` 非空且最多 480 字符，`topic` 最多 32，`theme` 最多 20。`limit`、`days`、`minutes` 均为 1 至 1440 的整数 | 标题、目标、物料、演示、实践、交流和招募文案 |
| `advice` | `brief` 为最新问题，去除首尾空白后不能为空，原文最多 480 字符。`theme` 最多 20，`goal` 最多 240，`venue` 最多 32，`flow` 最多 620，`facts` 最多 250。`recent` 为 0 至 3 条近期交流，每条最多 230。`target` 仅限建议、宣传文案、应急预案、物料清单、活动目标、筹备安排 | `answer` 为本机追问答复。建议最多 300 字符，其余类别最多 215 字符 |
| `recap` | `theme` 最多 20 字符，`goal` 最多 240，`notes` 最多 360，`photos` 为 0 至 12 条描述，每条最多 200。`total`、`arrivals`、`works` 为 0 至 999 的整数，签到数不得大于报名数 | `headline`、`overview`、`curation`、`next` |

追问优先参考本场的目标、场地、流程和日程物料。`recent` 只提供有限的对话上下文，先前提出的建议可能尚未采用。答复供主办方核对，不会直接改动方案、发信或预约。

这些数值是接口校验边界，实际活动也受工作台业务规则限制。长度按 JavaScript 字符串的 UTF-16 代码单元计。请求正文最多 19,600,000 个代码单元，标准输出最多 60,000 个代码单元。每个 Vite 进程一次只执行一项任务，超过 120 秒或客户端断开会终止子进程。来源或请求方式错误返回 403，参数错误 400，请求过大 413，正忙 429，模型或解码失败、超时返回 503。

每次调用启动 `python.exe -B run.py`，标准输入输出各传一个 UTF-8 JSON 对象。成功结果形如 `{"ok":true,"kind":"photos","result":[{}]}`。临时目录和模型缓存指向 `work/local24/`，设置 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`。子进程不保存用户图片。Qwen 的上下文窗口为 4096 个 token（`n_ctx=4096`），系统提示、输入资料和生成内容共用该窗口，单次最多生成 720 个 token，生成与批处理分别用 6 和 8 个线程。请人工核对生成内容。

## 视觉词库与验收

`visual.py` 的 `_TOPICS` 每行依次为中文标签和两条英文描述，用竖线分隔。当前 110 个主题覆盖风光、江景、建筑、街景、人文、展览、烹饪、静物、宠物、科技等。每条描述分别套用 `a photo of {}.` 和 `a picture showing {}.`，共 440 条提示。每批最多 16 条，文本编码后逐向量归一化，每个主题的四条向量取平均再归一化。`labels.npz` 中 `labels` 为 110 个标签，`vectors` 为 110 × 512 的矩阵。

`_ACTIONS` 另列 9 个动作，包括举机取景、观看展品、面向听众分享、合影、鼓掌、揉面、包饺子、切菜和翻炒。每个动作有 4 条英文描述和 3 个易混场景，同样各用两种模板。动作描述的 8 条向量归一化后求均值再归一化，每个易混场景单独保留一条合并向量。压缩文件中的 `actions`、`action_vectors` 和 `contrasts` 分别保存中文动作、9 × 512 动作矩阵和 9 × 3 × 512 对照矩阵。

照片推理仅需视觉 ONNX、预处理配置和词库。同一批图片共用一次加载的模型，ONNX 使用 4 个计算线程。先根据 EXIF 方向转正，再根据宽高比取中心裁剪或完整缩略图，比较视觉向量与词库的余弦相似度。`analyze(jpeg_bytes)` 返回 `subject`、两项 `alternatives`、`tone`、`layout`、`caption` 和 `uncertain`。亮度和色彩来自像素。低对比度、短边小于 48 像素、最高相似度低于 0.215 或前两名相差不足 0.012 会触发复核。相似度不能当作概率。模型只在给定主题中选择，不依赖文件名，不做身份、地址识别或文字转录。

动作判断复用同一次视觉推理，独立于主题排名和 `caption`。系统比较动作与易混场景的相似度、前两名动作的分差，以及中心裁剪与完整构图的判断是否一致。只有单个视图时判定更严格。证据充分时 `action` 为一句中文描述，`actionUncertain` 为 `false`。低对比度、短边不足 80 像素、长宽相差超过 4 倍或动作证据不足时，分别返回空字符串和 `true`。单张照片只能提示可见姿态，不能据此判断过程、意图或先后顺序。请在写入小结前核对。

仅在词库缺失或更换词条、编码器后执行以下第一行，**会覆盖 `labels.npz`**。第二行可独立验证词库结构、样图分类、方向和异常输入。跨平台重建后浮点数或压缩文件哈希可能变化，请重新验收并记录新哈希。

```powershell
python.exe -B backend\vision24\visual.py --build-labels
python.exe -B tests\vision24.py
```

### 示例作品

文件位于 `frontend/public/events24/`，取自 [scikit-image v0.22.0 的 data 目录](https://github.com/scikit-image/scikit-image/tree/v0.22.0/skimage/data)。作者及许可详见 [scikit-image 样图说明](https://scikit-image.org/docs/stable/api/skimage.data.html)。

| 文件 | 作品 | 作者和许可 |
| --- | --- | --- |
| [chelsea.png](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea) | 猫 Chelsea | Stefan van der Walt，CC0 |
| [coffee.png](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.coffee) | 咖啡杯 | Rachel Michetti，CC0 |
| [rocket.jpg](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.rocket) | 猎鹰 9 号搭载 DSCOVR 发射 | SpaceX，公有领域 |
