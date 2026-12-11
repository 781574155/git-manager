# Git Manager

Git Manager 是一个 Windows 桌面应用。点击左侧项目列表的「+」添加项目，可以按住 `Ctrl` 或 `Shift` 选择多个文件夹。添加后，右侧会在第一个新项目的文件夹中启动 Git Bash。

项目列表默认按最近打开时间排序，可以切换到名称升序，也可以按项目名称或路径搜索。有 Git Bash 会话在运行的项目会在列表项左上角显示绿点。

点击终端状态左侧的「在 IDE 中打开」图标可打开当前项目文件夹。图标旁的下拉菜单可为当前项目指定 IntelliJ IDEA、PyCharm 或 VS Code，选择会自动保存。选「自动」时，路径包含 `IntelliJ` 就使用 IntelliJ IDEA，包含 `PyCharm` 就使用 PyCharm，其余路径使用 VS Code。匹配不区分大小写，两者都出现时优先使用 IntelliJ IDEA。

点击 Git Bash 标签栏的「+」可以为当前项目新建终端，点击标签上的「×」关闭该终端。切换项目或标签时，每个终端会保留当前目录、命令输出和运行中的进程。点击项目列表中的「×」会直接移除项目并关闭该项目的所有终端，磁盘上的项目文件会保留。

项目列表及上次选中的项目会自动保存。重新打开应用时会为选中的项目启动一个新的终端会话。

点击左下角的设置图标，左侧菜单选中「快捷指令」时，右侧显示供所有项目使用的指令列表。点击列表右上角的「+」添加指令，也可以编辑、删除或拖动指令旁的手柄排序。在终端下方也可以直接拖动指令按钮排序。两处的顺序同步，重启后保留。单击指令会将一行 Bash 命令填入当前 Git Bash 标签，按 Enter 执行。也可以在编辑时勾选「点击后立即执行」。

在终端中按住 `Ctrl` 单击 HTTP 或 HTTPS 链接，可在默认浏览器中打开。Vite 等工具输出的本地开发地址也支持此操作。

## 运行

需要 Windows 10（版本 1809 或以上）或 Windows 11，以及 [Git for Windows](https://gitforwindows.org/)。Windows x64 便携版可以双击运行。

从源码运行需要 Node.js 24 和 npm。在 PowerShell 中执行：

```powershell
npm.cmd ci
npm.cmd start
```

## 打包

```powershell
npm.cmd run dist
```

输出文件为 `dist/GitManager-1.2.11-win-x64.exe`。在终端中单击右键，有选区时复制并清除选区，没有选区时粘贴剪贴板内容。粘贴后的文本使用正常输入样式。也可按 `Ctrl+Shift+C` 复制、按 `Ctrl+Shift+V` 粘贴。
