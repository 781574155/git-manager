<!-- postman-cli:installation:start -->
Postman CLI is installed on this device, and can be used for API Engineering work.
<!-- postman-cli:installation:end -->

## 开发约定

功能开发完成即可交付，无需运行测试或进行额外验证。

每次完成项目修改后，交付前自动打包一个新版本。除非用户指定版本号，否则执行 `npm.cmd version patch --no-git-tag-version` 递增补丁版本并同步 `package.json` 和 `package-lock.json`。随后执行 `npm.cmd run dist` 生成 Windows x64 便携版，并在交付时提供 `dist` 中的 EXE 路径。
