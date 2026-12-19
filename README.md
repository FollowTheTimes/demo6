# GENESIS · 弦光 ONE 三维发布剧场

一个由自然语言控制的实时 WebGL 产品发布会。弦光 ONE 是本项目原创的概念降噪耳机，编号 P-07。镜头、耳机、充电盒、部件与材质通过真实三维节点变换呈现。

![开盒升起](docs/open.png)

## 现场演示

1. 点击「开盖升起」，拖动旋转，用滚轮缩放。输入「换成黑金，只拆左耳」。
2. 输入「看看刚才那只耳机的内麦」，再问「它有什么作用？」。点击部件标签或「部件」可直接查看原理。
3. 说「用深海蓝来场 30 秒发布秀，重点讲外观」。核对镜头清单后点击「开演」。切换降噪版可以看到声学路径和抵消示意。
4. 空格暂停或继续，Esc 停止。点击「导演记录」核对指令来源和已执行动作。完整播放后可点击「交还样机」转入下一幕。

![拆解结构](docs/exploded.png)

## 工程说明

- 导演只返回受限动作，参数经服务端校验后由浏览器补齐前置操作。状态版本会丢弃被手动操作打断的旧响应。语义解析失败时标注「本地规则」。两种发布秀都有预设可播放的六镜头时间轴。
- `art/build.mjs` 为可编辑的参数化三维源文件。运行 `node art/build.mjs` 可生成两档 GLB。主场景包含独立铰链、左右耳和每侧八个可选部件，几何细节按材质合批。主画面选中某侧拆解时，非目标物体淡出以避免遮挡，物体装配坐标仍保留。
- 使用支持 WebGL 2 的浏览器。帧率与显卡、驱动和分辨率有关，可切换「流畅」档。麦克风输入与旁白使用浏览器的 Web Speech API。语音识别依赖系统授权和浏览器服务，旁白使用本机可用的中文语音。无麦克风时可完整使用文字、字幕和手动控制。
- 所有声学结构与曲线均为原理示意，不代表实验结果或真实产品规格。

## 本地运行

需要 Python 3.11+、Node.js 22.18+ 或 24、npm，以及一套兼容 Chat Completions 的模型服务。Windows 可直接双击 `start.cmd`。其他平台在项目根目录执行以下命令。

```sh
python -m venv .venv
# macOS / Linux
source .venv/bin/activate
# Windows PowerShell 改用 .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm ci
npm run build
python run.py
```

浏览器访问 [http://127.0.0.1:8766](http://127.0.0.1:8766)。服务默认仅绑定本机，Ctrl+C 停止。前端改动后需重新构建。开发时也可在后端运行期间执行 `npm run dev`。

### 模型配置

在项目根目录新建被 Git 忽略的 `apikey.txt`，按下列格式填写，值不用引号。也可设置环境变量 `AGENT_API_KEY`、`AGENT_BASE_URL` 和 `AGENT_MODEL`。示例里的密钥为空，需要自行填写。模型请求仅由 Python 后端发出。

```yaml
base-url: https://dashscope.aliyuncs.com/compatible-mode/v1
chat-path: /chat/completions
model-name: qwen4-35b-a3b
api-key:
```

当本地目录名恰为 `B1` 时，应用也能读取上一级目录的同名配置。优先级为环境变量、当前项目文件、上一级文件。服务不对公网提供访问，不要把密钥放进前端或提交历史。真实调用会消耗你的模型额度。

### 验证

```sh
npm test
python -m pytest -q
npm run build
# 以下两项需已运行的服务、联网和有效密钥，会产生真实模型调用
python tests/live.py
npm run e2e
```

Windows 浏览器测试默认使用 Edge。其他系统执行 `npx playwright install chromium`，可用 `BROWSER_CHANNEL` 指定可用渠道。运行状态与测试产物均被 Git 忽略。

[产品需求](PRD.md) · [实测记录](test-reports/验收报告.md) · [上一幕 · 任务指挥](https://github.com/FollowTheTimes/demo5) · [下一幕 · 悬疑剧场](https://github.com/FollowTheTimes/demo7)
