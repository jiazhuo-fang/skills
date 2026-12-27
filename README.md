# skills

私有 Agent Skills 的 monorepo 集合。每个 skill 作为独立包放在仓库根目录，互不耦合，后续新增 skill 直接加一个同级目录即可。

## 当前收录

| 包 | Skill | 说明 |
| --- | --- | --- |
| [picturebook-china-toddler](picturebook-china-toddler/) | `english-picturebook-video` | 面向中国低幼家庭的英文/古诗绘本视频制作工作流 |

## 目录约定

```text
skills/                          # 本仓库根目录
  README.md
  .gitignore
  <skill-package>/               # 一个私有 skill 包
    README.md
    package.json                 # 如有脚本与测试
    skills/<skill-name>/SKILL.md
    examples/
    tests/
```

约定：

- 一个目录对应一个可独立安装、独立演进的 skill 包。
- 包内命令、测试和文档以该包根目录为工作目录，不依赖仓库根目录的相对路径。
- 密钥、本机配置、生成素材、个人制作项目不入库。
- 新增 skill 时：新建包目录，补齐 `SKILL.md` 与包内 README，并在上表登记。

## 使用某个 skill

进入对应包目录后，按该包 README 安装与运行。例如绘本视频：

```bash
cd picturebook-china-toddler
npm run check
npm test
```

安装时使用包内的 skill 目录，例如 `picturebook-china-toddler/skills/english-picturebook-video`。
