# Git Manager

**在 Windows 上，按项目管理 Git Bash 终端。**

[下载 Windows x64 便携版](https://github.com/781574155/git-manager/releases/latest) · [快速上手](#快速上手) · [从源码运行](#从源码运行) · [反馈问题](https://github.com/781574155/git-manager/issues)

Git Manager 把本地项目、终端标签和常用命令放在同一个窗口里。选中项目，Git Bash 就会在对应目录打开。你可以在一个标签里运行前端开发服务，在另一个标签里查看代码差异，再切到后端项目排查日志。切回来时，原来的命令输出和进程都还在。

![Git Manager 界面示例。左侧按项目切换，右侧在两个 Git Bash 标签间切换，底部是自定义快捷指令。](docs/git-manager.png)

## 快速上手

支持 **Windows 10 1809 及以上版本和 Windows 11（x64）**。使用便携版无需安装 Node.js。

1. 安装 [Git for Windows](https://gitforwindows.org/)，确认可以打开 Git Bash。
2. 在 [最新版本](https://github.com/781574155/git-manager/releases/latest) 的 **Assets** 中下载 `GitManager-<版本号>-win-x64.exe`，双击运行。
3. 点击左侧「项目」旁的 **＋**，选择本地项目文件夹。按住 `Ctrl` 或 `Shift` 可以多选。
4. 在右侧的 Git Bash 中运行 `git status -sb` 查看当前分支和文件变更。点击标签栏的 **＋**，即可在同一项目下打开第二个终端。

## 日常使用

| 想做什么 | 如何操作 |
| --- | --- |
| 找到项目 | 输入项目名或路径中的几个字符，支持模糊搜索。列表默认按最近打开时间排序，也可切换为名称升序。 |
| 找到正在运行的终端 | 查看项目名旁的绿点。点击项目即可回到该项目上次选中的标签。 |
| 查看仓库状态 | 将鼠标悬停在右上角的 ⓘ 上，查看项目路径、`origin` 地址、当前分支和未提交文件数。 |
| 打开项目目录 | 点击工具栏的文件夹图标，在 Windows 文件资源管理器中打开当前项目。 |
| 打开编辑器 | 点击「用 IDE 打开」自动选择编辑器，或从下拉菜单中选择 VS Code、IntelliJ IDEA 或 PyCharm。 |

### 把常用命令放到终端下方

打开左下角的「设置」→「快捷指令」，点击 **＋**，为一行 Bash 命令取个名字。例如，将 `git log --oneline -10` 保存为「最近提交」，以后在任何项目里都能使用这个按钮。

默认点击按钮只会填入命令，按 `Enter` 后执行。勾选「点击后立即执行」可以省去确认步骤。你还可以用颜色区分指令，拖动按钮调整顺序。

### 终端快捷键

| 操作 | 快捷键或鼠标动作 |
| --- | --- |
| 搜索当前标签保留的输出 | `Ctrl+F` |
| 跳到下一处 / 上一处匹配 | 在搜索框中按 `Enter` / `Shift+Enter` |
| 关闭搜索栏 | `Esc` |
| 复制 / 粘贴 | `Ctrl+Shift+C` / `Ctrl+Shift+V` |
| 复制选区并取消选中，无选区时粘贴 | 在终端中单击右键 |
| 在默认浏览器打开 HTTP 或 HTTPS 链接 | 按住 `Ctrl` 单击链接 |

<details>
<summary>切换项目、退出应用或移除项目时，终端会怎样？</summary>

- **切换项目或标签**时，每个终端都会保留工作目录、输出和运行中的进程。
- **退出应用**会关闭终端。下次启动时，应用会恢复项目列表和上次选中的项目，并为它新建一个 Git Bash 会话。
- **移除项目**会立即关闭该项目的所有终端，磁盘上的文件会保留。搜索期间会隐藏移除按钮，清空搜索框后即可看到垃圾桶图标。

</details>

<details>
<summary>项目列表、仓库信息和 IDE 选择还有哪些细节？</summary>

- 右键单击项目行可复制项目名称。拖动列表右侧分隔线调整宽度，重启后仍会保留。
- 每次展开 ⓘ 信息面板都会刷新仓库状态。未提交文件数包含已暂存、未暂存和未跟踪的文件，同一路径只计一次，忽略的文件不计入。
- 自动选择 IDE 时，应用会依次检查项目路径中是否包含 `IntelliJ` 或 `PyCharm`，匹配时忽略大小写。两者都没匹配时使用 VS Code。手动选择仅对本次打开生效。

</details>

## 从源码运行

在 Windows 上安装 Git for Windows、Node.js 24 和 npm，然后在 PowerShell 中执行以下命令。

```powershell
git clone https://github.com/781574155/git-manager.git
cd git-manager
npm.cmd ci
npm.cmd start
```

应用使用 Electron 构建桌面窗口，通过 node-pty 启动 Git Bash，并用 xterm.js 显示终端。主进程入口是 [src/main.cjs](src/main.cjs)，界面和终端标签逻辑在 [src/renderer.js](src/renderer.js)，Git Bash 启动与仓库查询逻辑在 [src/git-bash.cjs](src/git-bash.cjs)。

| 命令 | 用途 |
| --- | --- |
| `npm.cmd run check` | 检查主要 JavaScript 文件的语法 |
| `npm.cmd run dist` | 使用 electron-builder 生成 Windows x64 便携版，输出到 `dist/GitManager-<版本号>-win-x64.exe` |

## 参与贡献

欢迎通过 [Issues](https://github.com/781574155/git-manager/issues) 提交问题和功能建议。报告问题时，请附上 Windows、Git Manager 和 Git for Windows 的版本，以及复现步骤、预期结果和实际表现。粘贴终端输出前，请隐去令牌、私有仓库地址等敏感信息。

提交 [Pull Request](https://github.com/781574155/git-manager/pulls) 时，请说明改动解决的问题和复现或验证方法。涉及界面变化时，欢迎附上截图。

## 许可证

本仓库目前尚未指定开源许可证。
