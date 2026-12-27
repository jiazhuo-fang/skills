# ZG English Picturebook Video · Production workflow v3.2

把原创主题做成可审核的图像故事视频。先根据需求推断语言、角色和背景，写出剧本后用审核动画请人确认；剧情符合预期后，再通过统一通道调用 Seedance 等模型生成画面和视频。

## 上手顺序：先确认剧本，再做画面和视频

1. **第 1 句（出偏好和剧本，先不要做视频）**：
   > 帮我做一个「偷藏月亮的小狐狸」的英文绘本视频。先给我看创作偏好和分镜审核。
2. **第 2 句（确认或修改剧本）**：
   > 第 3 镜改成小狐狸把月亮藏进云里，其他保留。改完再给我看一遍。
3. **第 3 句（剧本确认后，才进入画面）**：
   > 剧本可以，开始做定妆图和分镜图。预览通过后再做动画。

**批量提效（同角色连做多集）**：
> 帮我沿用上一集的小狐狸角色，批量建 3 集英文绘本系列：小狐狸找星星、小狐狸帮青蛙、小狐狸分苹果。

## 中国 2–3 岁家庭：独立创作模式

当目标是中国小朋友和宝妈，英语是**依托中文生活的轻量、有意义的接触**，不是把孩子放进英语视频里“磨耳朵”。创作层新增 `china-toddler-2-3` 剧本结构：同时明确孩子与照护者需求、可观察的发展目标、故事里的趣味机制、自然出现的英文短句、中文亲子提示，以及离开屏幕后可做的游戏。每镜含角色及声音、起点/动作/终点、画面与运镜约束，便于交给 AI 视频生成；结构校验不能证明孩子真的觉得好玩或学会了什么，需真人审核。

```bash
node skills/english-picturebook-video/scripts/workflow.mjs init ./projects/sock-story --title "Where Is My Sock?" --audience china-toddler-2-3
# 填入创作简报、角色与分镜后：
node skills/english-picturebook-video/scripts/workflow.mjs validate ./projects/sock-story
node skills/english-picturebook-video/scripts/workflow.mjs story-plan ./projects/sock-story
node skills/english-picturebook-video/scripts/workflow.mjs prompt-audit ./projects/sock-story
```

完整参考剧本见 [找袜子示例](examples/china-toddler-sock/storyboard.json)，方法论和字段说明见 [创作规则](skills/english-picturebook-video/references/story-rules.md)与[剧本契约](skills/english-picturebook-video/references/data-contract.md)。该模式采用严格审核，不支持 `--fast`。国家卫健委建议 3 岁前不接触屏幕；面向这一年龄段时，视频定位为**家长创作/预览资料**，亲子使用优先音频、纸质画面和实物游戏，不将看视频宣传为推荐的英语学习方法。内容创作先做目标用户分析，再写导演阐述、平面调度、具名角色、节拍板和可拍分镜，最后才翻译成提示词。古诗创作必须先确认受众年龄，并写出时代房屋、地面逻辑和可见动作。剧本写完后先交付审核画布，等用户用自己的话确认，才能进入画面和视频。调用 Seedance 前，由 skill 判断哪些连续分镜可以合成，并先写好多镜头文本再提交。古诗同一空间的后续请求默认接上一段真实尾帧，QC 要对照已批准的静帧。回归问题和修复记录见 [REVIEW-LOG.md](REVIEW-LOG.md)。

完整链路的纸面演练见[《小蝌蚪找妈妈》八镜剧本](examples/china-toddler-tadpole/storyboard.json)与[跨三阶段流程复盘](skills/english-picturebook-video/references/integrated-production.md)：剧本计划 44.5 秒，扣除一处 0.3 秒叠化后为 **44.2 秒**，预计申请 47 个整秒的视频生成额度（不是价格）；每镜先分配起承反应时间，再选择角色和镜头。v3 会**先生成/导入配音，再做锚点和分镜图片**；配音测量后重新执行 `story-plan`，防止真实朗读超出单镜上限，也不再让短台词把创作时规划的镜头压缩得仓促。这里没有发起真实视频生成。

[提示词前置要素审计](skills/english-picturebook-video/references/prompt-audit.md)把剧本字段编译成**和实际接口相同**的锚点图、首帧图与单镜视频提示词：检查角色与场景锚点、开场姿态、可见动作、结束状态、机位、画风、约束、首帧画幅与视频模型参数。`prompt-audit` 不发请求、不输出图片字节；剧本审查前和配音／首帧素材就绪后各执行一次。确定性的冲突会阻止 v3 的审批或付费请求，但“笑点是否可见、角色是否像原设”仍必须由人看样片。

视频制作新增[分镜表演与验收标准](skills/english-picturebook-video/references/video-production.md)：剧本指定**最难拍清的表情/笑点镜头**作样片，而非固定第一镜；每镜写清观众该看到什么、哪些变形或错位必须退回。生成后 `workflow.mjs qc <project> --scene 03` 输出 320px 以内首/中/尾缩略图与简要技术告警；实际观看并听辨角色后，用 `--decision pass|fail --note "理由"` 逐镜签收。全部镜头通过后才允许导出最终动画；再以 `qc <project> --final` 检查接缝、字幕、配音并记录成片意见，才会标记可交付。技术通过不代表笑点成立或配音正确。默认视频模型是 Seedance 2.6 Flash `doubao-seedance-2-6-flash-261215`，单镜 4–30 秒；旧版 Dreamina Seedance 2.0 型号会在提交前被拒绝。真实权限和价格仍以服务商为准。

视频合成详见[逐镜接缝与合成规则](skills/english-picturebook-video/references/seams-and-render.md)：旧版仅支持 `transitionSeconds=0` 硬切或逐片淡入淡出后拼接；新版 v3 可以在下一镜的 `shot.seamFromPrevious` 单独设 `cut`、`crossfade`、`fadeblack`、`wipeleft`、`wiperight` 和时长。真正的重叠转场会同步压缩总时长，配音延后到转场结束再进入，字幕依据新的时间线导出；若留白不足则拒绝剪断台词。可选连续配乐与人声侧链压低；改变转场只重渲染，不重做付费镜头。

### 装完提示缺 `ffmpeg / ffprobe` 或想换好听配音怎么办？

1. **一键补装 FFmpeg（免 Homebrew）**：
   ```bash
   node skills/english-picturebook-video/scripts/workflow.mjs setup-ffmpeg
   ```
2. **一键装免费好听配音（无需外部剪辑软件，告别机械 `say`）**：
   ```bash
   node skills/english-picturebook-video/scripts/workflow.mjs setup-voice
   ```
   内置 4 套儿童绘本专属自然神经音色预设（`--voice-preset`）：
   - `kid-cute`：可爱英文童声（`en-US-AnaNeural`，默认推荐）
   - `storyteller-warm`：温暖绘本女老师（`en-US-JennyNeural`）
   - `british-gentle`：温柔英式绘本腔（`en-GB-SoniaNeural`）
   - `bilingual-dialogue`：多角色分音色对话（旁白 + 小主角 + 妈妈）
3. **保留视频自带原声**：若图生视频本身带有英文配音，建项加 `--clip-audio`（或 `voice.engine = "clip-audio"`），注册视频时会自动提取并保留原生英文配音，不再被静音扒掉。
4. **先确认简报和剧本**：先确认语言、受众和故事类型，再写分镜。定妆图在故事确认之后单独审核，不和未确认的剧本一次放行。

## v3.1 核心升级亮点

- **按分镜时长生成**：每镜使用自己的最佳时长，Seedance 2.6 Flash 单次上限 30 秒。当前执行是一镜一次请求；`generation-plan` 里的打包只作为未验证建议。费用需按当前刊例核对，脚本不报过期积分。
- **默认严格审核**：通用项目默认 `strict`。`--fast` 只在用户明确要求草稿流时使用。批准审核、故事、预览和样片都需要 `--confirm`。内置免费 `edge-tts` 神经配音，并支持按角色切换音色。
- **角色一致性更稳**：生图 API 与手动导出包自动注入 `visualBible.mustKeep` 约束；微调文案/错别字不再作废 24 小时授权额度。
- **成片质感更好**：镜头间自动加 0.3s 轻转场、短动画优先平滑微变速替代尾帧硬定格、中文断行避开行首标点、自动输出 `outputs/cover.png` 封面图。片尾单词卡默认关闭，只有明确需要复习卡时才打开。
- **批量提效**：生图与视频均支持有界并发；新增 `batch-init` 命令，换一组主题 1 秒批量初始化整套系列项目并自动复用画风与角色锚点。

## 完整制作路径

| 阶段 | 自动完成 | 需要你参与 |
| --- | --- | --- |
| 主题与偏好 | 沿用画幅、声音、字幕等设置 | 提供主题；首次选择偏好 |
| 故事与角色 | 原创双语故事、分镜、角色设定 | 集中查看故事和角色参考 |
| 场景与配音 | 生图；使用已配置配音工具或本机声音，按实际朗读长度排时间 | 缺服务配置时选择素材来源 |
| 成片预览 | 静态插画 + 正式配音 + 双语字幕 | 查看预览、提出修改 |
| 正式动画 | 先做首镜样片，再在授权任务数量内续跑其余镜头、查询下载 | 查看样片及异常输出 |
| 导出与修改 | 合成 MP4、三种 SRT 与可编辑分镜清单；只重做受影响素材 | 查看成片，按需局部修改 |

一般模式默认五镜，可调整为 1–24 镜；默认 9:16 全屏插画与成片，卡片式排版可另选。时长跟随实际配音。没有动画素材时会明确报缺失，不会把静态预览显示为动画完成。

## 安装与使用

安装子目录 `skills/english-picturebook-video`，每个故事存放在独立项目目录。对 Codex 说：

> 用 $english-picturebook-video 做一条小兔子学会分享的英文绘本视频。沿用蜡笔画风，面向 4–8 岁孩子。先给我看带配音字幕的预览，通过后再做动画。

局部修改：

> 第三幕的小兔子变样了，只重做这一幕，其他保留。

## 运行条件与边界

- Node.js 22+，媒体处理需要 FFmpeg/FFprobe，FFmpeg 须含 ASS 字幕滤镜。
- 故事与自然语言修改由调用 Skill 的 AI 执行；脚本没有隐藏的文案生成服务。
- 图片/动画 API 需要用户自己的 Ark/LAS 账号、模型权限和额度。默认 manual-seedance 不会自动提交付费素材任务。
- 配音支持逐句导入，也支持显式选择 macOS say。其他语音工具生成后可导入，没有预设云端 TTS 接口。
- 自动生成受请求次数、重试次数和视频秒数限制；这是任务额度，不是金额上限。费用查服务商账单。
- 自动续跑是可重复调用的有界命令，不安装常驻后台服务。画面一致性、发音、字体需要视听检查。
- timeline.json 是可编辑分镜和媒体清单，不是剪映或 ChatCut 原生工程。

## 开始制作

以下命令按源码目录运行；安装后用脚本的实际绝对路径。准备故事时由 AI 写入 storyboard.json。

```bash
# 单集：默认严格审核
node skills/english-picturebook-video/scripts/workflow.mjs init ./projects/my-story --title "Benny Shares an Apple" --request "帮我做一条小兔子分享苹果的英文绘本视频"
node skills/english-picturebook-video/scripts/workflow.mjs doctor ./projects/my-story
node skills/english-picturebook-video/scripts/workflow.mjs validate ./projects/my-story
node skills/english-picturebook-video/scripts/workflow.mjs review ./projects/my-story
node skills/english-picturebook-video/scripts/workflow.mjs status ./projects/my-story

# 批量提效：复用同一角色与画风，一键初始化多集系列项目
node skills/english-picturebook-video/scripts/workflow.mjs batch-init ./projects/series --themes "Benny Shares an Apple|Benny Finds a Star|Benny Helps a Frog" --reuse ./projects/my-story
```

[完整制作说明](skills/english-picturebook-video/references/production-workflow.md) 包含偏好复用、素材导入、配音、预览、局部重做和恢复命令。[BytePlus 配置与授权](skills/english-picturebook-video/references/byteplus-ark.md) 说明 API 自动生产。

## 项目结构

```text
my-story/
  brief.json
  storyboard.json
  preferences.json
  workflow-state.json
  assets/
    anchors/
    images/
    clips/
    audio/
  outputs/
    preview.mp4
    final.mp4
    final.en.srt
    final.zh.srt
    final.bilingual.srt
    final.timeline.json
    delivery-report.json
```

素材记录包含输入指纹和文件摘要。修改后会标记过期素材；续跑保留有效部分。付费提交结果未知时暂停核对，不盲目重发。旧项目文件保留；首次使用新版需 register 既有素材，旧状态不会自动转换为新授权。

## 验证

```bash
npm run check
npm test
```

测试涵盖真实 FFmpeg 转换、带空格路径、按音频时长生成字幕、预览与导出、依赖失效，以及模拟服务商的额度、样片门槛、重复提交和下载恢复。模拟 API 不代表已连通真实付费账号。

## License

Apache-2.0。第三方模型、声音、字体与素材适用各自许可。使用原创、授权或公有领域素材，不上传密钥、用户录音和生成素材到公开仓库。
