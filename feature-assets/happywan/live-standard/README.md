# HappyWan Standard live acceptance / HappyWan 标准版实网验收

The isolated test project submitted the seven scenarios below to Alibaba Cloud Model Studio in Beijing on December 8, 2026 (UTC+08:00). The provider adapter was tested on `a66a376c37fe91485ba7f108952fdc431561ced0`. The source media was generated locally for this test.

2026 年 12 月 8 日（UTC+08:00），在独立验收工程中通过北京地域的阿里云百炼运行以下 7 个标准版用例。适配器版本为 `a66a376c37fe91485ba7f108952fdc431561ced0`，参考素材为本地生成的测试素材。

| Case / 用例 | Status / 状态 | Saved output / 保存的产物 |
| --- | --- | --- |
| 01. Text to video / 文生视频 | succeeded | [MP4](../live-standard-text.mp4) |
| 02. First frame only / 仅首帧 | succeeded | [MP4](02-video.mp4) |
| 03. First and last frames plus JPEG output / 首尾帧和独立 JPEG 尾帧 | succeeded | [MP4](03-video.mp4), [JPEG final frame](03-last-frame.jpg) |
| 04. Last frame only / 仅尾帧 | succeeded | [MP4](04-video.mp4) |
| 05. 50 images, 10 videos and 10 audio files / 50 图、10 视频、10 音频 | succeeded | [MP4](05-video.mp4) |
| 06. Video edit / 视频编辑 | succeeded | [MP4](06-video.mp4) |
| 07. Forward video extension / 视频向后续写 | succeeded | [MP4](07-video.mp4) |

[Job receipts, generation inputs and media facts / 回执、输入参数和产物信息](receipts.json)
