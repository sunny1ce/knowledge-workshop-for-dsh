# 知识点工坊 · Knowledge Workshop for DeepSeek

面向高校计算机、网络空间安全课程的第三方 DSH 插件。插件试用版 1.0.0-rc.2，基于知识点工坊 0.40.1。适用于个人电脑上的本地 DSH 会话。

## 第一次使用

1. 安装兼容的 Node.js 和 DSH。推荐 Node.js 24.22.3 及 DSH 0.3.0-rc.4。已有可用的 DSH 时，先退出正在使用的 Web 服务。
2. 在插件文件所在目录打开 PowerShell，执行以下命令。首次安装需要联网下载依赖。

```powershell
dsh plugin --profile web add ./knowledge-workshop-dsh-1.0.0-rc.2.tgz
dsh web
```

3. 在 Web 设置中使用自己的模型账号。新建会话，输入「使用 cyber-teaching 技能，打开知识点工坊」。若工具未出现，请在插件管理中确认已启用，重启 Web 后新建会话。
4. 尝试下面的课件任务。生成后点击回复中的本机链接，查看内容，试讲并导出 PPTX。服务随 DSH 退出而关闭，下次打开仍能从项目列表找到已保存的课件。

> 使用 cyber-teaching 技能，为计算机网络大二学生设计一节 15 分钟的传输时延与传播时延课。先给出三页大纲，每页包含时长、要点和教师讲稿。等我确认后用 workshop_create_lesson 保存为可编辑课件。

## 能力和边界

- workshop_open 按需启动本机创作工坊和教学管理，不自动打开浏览器。只在运行 DSH 的电脑上打开链接。
- workshop_create_lesson 把对话中的教学内容保存为新项目。每次新建 2–40 页、合计不超过 120 分钟的文本课件，保留逐页讲稿。微实验和互动题可在编辑器继续添加，工具不会发布给学生。
- 对话使用 DSH 的模型配置，模型服务商可能计费。两个本地工具不代收密钥、不代购额度、不另行调用模型。工作台内独立 AI 备课需要另外配置引擎和凭据，可直接使用 DSH 对话完成内容生成。
- 默认数据目录为用户目录下的 .knowledge-workshop/dsh。启动 DSH 前可设置 KNOWLEDGE_WORKSHOP_HOME，建议选择独立空目录。仅用于个人本机，不用于共享远程服务器。不要在对话中粘贴 API Key、学生信息或未脱敏资料。
- 需要停用时关闭服务，执行 `dsh plugin --profile web remove knowledge-workshop-dsh` 后重启。卸载不主动删除教学数据。更新前先备份数据，再安装新版本。
- 第三方试用插件，未获 DeepSeek 官方收录。使用前请确认适用的授权范围。
