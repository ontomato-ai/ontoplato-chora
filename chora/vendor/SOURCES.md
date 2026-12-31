# Kepler 静态资源来源
vendor/kepler 下的相对路径对应 Kepler.gl 3.3.0-alpha.37 默认静态源 https://studio-public-data.foursquare.com/statics/keplergl/ 下的同名文件。2026-12-10 打包时将图标目录、图层选择背景、空底图缩略图与效果选择预览改为同源加载。SQL.js 与 Parquet WASM 取自 package-lock.json 锁定的 npm 包。瓦片来源与署名见 [样例底图署名](../examples/basemap/ATTRIBUTION.md)。

高德瓦片的坐标转换使用 [coordtransform 2.1.2](coordtransform/LICENSE)，沿用原 MIT 许可。
