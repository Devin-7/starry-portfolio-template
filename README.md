# 星空作品集模板 · Starry Portfolio

一件项目，一颗星。上传自己的图片、影片或链接，自动生成可点击的星空作品集。

本仓库默认 **0 项目、0 项目星标**，不含原作者的作品、影片、简历或联系方式。原作者授权分发的笔刷素材随包提供，不需要从原作品集网站下载。

## 本地使用

安装 Node.js 22.13+（推荐 Node 24 LTS），下载本仓库 ZIP 并解压，在目录中运行：

```sh
npm ci
npm run dev
```

打开终端显示的本地地址，点击 **上传自己的项目**：

- **上传图片 / 视频**：每个文件生成一件项目，名称取自文件名。支持 JPG、PNG、WebP、GIF、AVIF、MP4、WebM。
- **按文件夹导入**：选择包含多个项目子文件夹的目录，每个子文件夹生成一件项目；同一文件夹内的图片和视频归为该项目。直接选择一个项目文件夹也可以。
- **添加链接项目**：填写名称、简介及 HTTP(S) 链接。点击星星进入详情，再打开项目链接。
- **导入项目包**：导入由此模板导出的 ZIP。

视频自动读取时长并尝试截取封面；已有图片优先选择文件名带 `cover`、`poster` 或“封面”的图片。读取不了的视频可添加图片封面，浏览器实际播放取决于视频编码；推荐 H.264 MP4 或 WebM。

项目库中可改名、填写简介和链接、调整顺序、删除项目。一个项目始终对应一个星标，不额外添加简历星标。星标使用 JS 路由，地址可复制，支持浏览器前进后退、键盘与手机两次点按。

## 数量与保存

不设置项目数量的固定最小值或最大值，0、1、数百件作品均可使用。星图根据屏幕尺寸自动分页，搜索可直接找到项目。每件作品在所有分页中恰好对应一颗星；不会把所有项目强行堆在一个屏幕上。

上传内容通过 IndexedDB 保存在**当前浏览器、当前站点路径**中。刷新后仍在；其他浏览器、其他设备及其他地址的资料互不相通。清除浏览器数据会删除本地库，请使用 **导出项目包** 备份。内容不会上传到模板作者或任何第三方账户。

实际容量仍受设备内存、浏览器存储配额和视频解码能力限制。浏览器 ZIP 导入支持解压后 512 MB 以内；更大的包可用下面的命令导入。项目包使用常规 ZIP，导出总素材限制在 3.5 GB 以内以避开 ZIP32 的约 4 GB 上限。这些是素材容量限制，不是项目数量限制。

## 把自己的作品发布成网站

网页上传只改变本地浏览器，不会自动改写源码或 GitHub。需要让其他人看到同一套作品时：

1. 在“管理作品”中点击 **导出项目包**。
2. 将项目包导入源码（路径含空格时保留引号）：

```sh
npm run import -- "/你的路径/starry-projects.zip"
npm run build
npm run preview
```

导入程序只接受项目清单和媒体文件，将其写入 `public/projects/`，并把原目录备份到 `artifacts/`。它会检查路径，拒绝覆盖源码或执行文件。

3. 将生成的 `dist/` 整个目录上传到静态托管服务，如 GitHub Pages、Cloudflare Pages 或 Netlify。采用相对资源路径，可部署在域名子目录。
4. 发布后用新的浏览器或无痕窗口检查。已在同一地址保存过个人项目库的浏览器会继续显示自己的本地版本。

如果使用 GitHub Pages：在自己的仓库中构建并部署 `dist/`；本模板本身只提供空白源码，不会替你上传项目。`public/projects/media/` 默认被 Git 忽略；确实希望公开自己的素材时，可按需调整 `.gitignore`。构建会包含这些本地素材，与是否 Git 跟踪无关。

## 保留的视觉效果

- 基于 Canvas / Three.js 的动态油画笔触星空。
- 深色毛玻璃作品标签；按作品顺序自动编号。
- 悬停：由画面颜色生成的粒子汇聚成图片 / 静音视频；移出：粒子散开消失。
- 点击：以所点星核为中心 0.42 秒放大到 10 倍进入黑暗；详情从黑暗中快速后拉缩小。
- 详情页两侧油画笔触、暂停按钮与减少动态效果设置。

## 开发与打包

```sh
npm test
npm run build
npm run package
```

`npm run package` 仅打包允许列表中的源码和主题文件。它会拒绝包含非空项目清单的通用模板包，避免误公开个人作品。生成文件为 `artifacts/starry-portfolio-template.zip`。日常分享自己的作品应使用项目包或 `dist/`，不要使用通用模板打包命令。

源代码使用 MIT 许可。主题画作、笔刷及依赖分别遵循 [素材说明](ASSETS.md)。项目文件夹格式见 [导入指南](docs/PROJECTS.md)。

## English quick start

An empty, reusable portfolio template: one uploaded project creates one star. Run `npm ci && npm run dev`, then use the project manager to import your own images, videos, folders, or links. Projects are saved locally in IndexedDB. Export a project ZIP for backup; run `npm run import -- path/to/starry-projects.zip` and `npm run build` to publish your content. Star navigation paginates dynamically, with no fixed project-count cap. Device and storage limits still apply. No original portfolio projects or personal information are included.
