# 知识点工坊 · Knowledge Workshop

[打开网页版](https://sunny1ce.github.io/knowledge-workshop-for-dsh/web/) · [下载离线版](https://sunny1ce.github.io/knowledge-workshop-for-dsh/workshop-offline-1.0.0.zip) · [多版本入口](https://sunny1ce.github.io/knowledge-workshop-for-dsh/)

网页版与单文件离线版支持编辑、试讲、JSON 备份与教师版/学生版 PPTX 导出。两版均在浏览器本地保存，换设备请使用 JSON 备份。AI 备课采用手动复制指令、粘贴结果的方式，不在网页中存储模型密钥。

## DSH 插件

面向高校计算机课程的 DeepSeek Harness（DSH）第三方插件。把备课对话整理为可编辑课件，逐页调整要点和教师讲稿，试讲并导出 PowerPoint。内含一节 15 分钟的「数据包要走多久？」示例课。

[Windows 试用包](https://raw.githubusercontent.com/sunny1ce/knowledge-workshop-for-dsh/main/windows.zip) · [TGZ 插件包](https://raw.githubusercontent.com/sunny1ce/knowledge-workshop-for-dsh/main/knowledge-workshop-dsh-1.0.0-rc.2.tgz) · [使用指南](guide.md) · [校验值](SHA256SUMS.txt)

## 安装方式

### 在 DSH 里发现并安装

1. 打开 DeepSeek Harness 的「插件」，在「实验性插件」中开启「自定义插件索引」。
2. 在「发现」中选择「添加索引源」，粘贴下方完整地址。
3. 找到「知识点工坊」，核对作者 sunny1ce、版本 1.0.0-rc.2 和 Git 来源，确认安装。按宿主提示重启，再新建会话。

```text
https://raw.githubusercontent.com/sunny1ce/knowledge-workshop-for-dsh/main/index.json
```

这是独立索引。普通 DeepSeek 网页聊天和手机聊天应用不能直接加载该插件。

### 下载到本机

推荐 Node.js 24.22.3、DSH 0.3.0-rc.4。Windows 用户可解压 windows.zip，关闭正在运行的 DSH Web，双击「知识点工坊.cmd」，按 1 安装，按 2 打开。命令行用户也可以在 TGZ 所在目录运行以下命令。

```powershell
dsh plugin --profile web add ./knowledge-workshop-dsh-1.0.0-rc.2.tgz
dsh web
```

### 第一次试用

> 请使用 cyber-teaching 技能，调用 workshop_try_sample 创建网络时延示例，并给我编辑链接。

示例课件内容来自内置模板。模型对话使用你在 DSH 设置的账号，可能产生费用。请勿把 API Key 或学生个人信息发到对话中。此试用版用于个人本机，课件默认保存在用户目录的 .knowledge-workshop/dsh。更新前请备份该目录，卸载插件会保留教学数据。

## 演示

[查看 13 秒工作台操作录屏](https://raw.githubusercontent.com/sunny1ce/knowledge-workshop-for-dsh/main/demo.webm)

![网络时延示例的编辑页面](editor.png)

本项目由 sunny1ce 独立提供，未经 DeepSeek 官方收录或背书。随附第三方资源的许可声明见包内对应目录。
