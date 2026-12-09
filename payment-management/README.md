# DramaVideo 支付管理交互原型

[打开支付管理](https://zanehawkelin-lang.github.io/drama-statistics-review/payment-management/#payment)

在支付方案中分别配置 Apple Pay、Google Pay、CardPay 和 PayPal，然后把整套方案分给站点。支付管理、推广链接与充值模板各自保存当前页面的站点筛选。

## 支付方案

- 在列表中可查看六个站点各用哪套方案、每种方式的默认 PSP 以及分流比例。点击方案名称查看详情。新建或复制的方案可以先保存为待分配。
- Apple Pay、Google Pay 和 CardPay 支持选择默认 PSP。开启分流后可添加多家服务商，手动将整数比例调整至合计 100%。0% 暂停该服务商在该方式的一次性新订单分流。
- PayPal 使用专用通道。每种支付方式均可设置为关闭、仅白名单或正式开放。每家 PSP 的当前主账户、站点授权和交易能力由开发维护。
- 每站同时生效一套方案。分配前显示站点兼容性、将被替换的方案和受影响的白名单。移出方案且未重新分配的站点等待下一次分配。
- 进入「分配站点」及保存时自动读取开发维护的演示开通范围，也可点击「同步开通状态」。勾选「全选站点」可一次分配六站。同步只更新可用范围，站点分配、开放状态、权重和测试名单在相应操作保存后生效。
- 演示接入数据由 `site-capabilities.js` 提供，按环境、PSP、支付方式列出开通的站点。六站均已配置支持的 Apple Pay、Google Pay、CardPay 和 PayPal 通道。正式接入应以实际商户授权为准。
- 示范站点为 TideWatch、QuikDrama、PlotNests、Prutora、Dramazas 和 Dramuzi。初始标准方案应用到 TideWatch 和 QuikDrama，CardPay 按 Waffo 70% 和 Subotiz 30% 分流，PayPal 仅向白名单开放。

## 测试名单与下单

- 在「测试白名单」点击「添加测试用户」。页面已选定具体站点时，直接输入本站用户 UID。在「全部站点」或多站点范围下，先选一个站点。支持批量粘贴 UID 和移除授权。
- 展开「测试范围」可以调整支付方式、测试 PSP 和有效期。支付方案随站点自动匹配，服务商按本站正式环境的开通情况列出。旧版沙箱 UID 若需用于正式测试，须重新添加。
- 推广链接可跟随站点方案或指定 PSP。跟随方案时，正式订单按本站用户 UID 和支付方式匹配白名单。普通用户按公开的默认或分流配置收款。新建订阅按相应默认 PSP 的订阅能力校验，原订阅及退款沿用订单记录。已有明确指定收款账户的推广链接保留绑定。
- 原型在当前浏览器内模拟付款、回调、权益和退款。历史订单保留下单时的环境、收款账户和方案。域名仅用于呈现推广地址。
- 所有商户号、授权范围、流量占比、商品和交易能力均为演示配置。PayPal 和 Antom 示例主账户开通一次性收款。实际接入时由开发提供商户账户及其已开通能力。

## 运行与检查

在本目录启动静态服务后访问支付管理。独立的 SKU 入口位于 [sku/](./sku/)。

```sh
python3 -m http.server 8798 --bind 127.0.0.1
```

[本机支付管理](http://127.0.0.1:8798/#payment)

```sh
node check-model.cjs
node check-page-scopes.cjs
node check-plan-model.cjs
python3 build.py
```

构建脚本同时更新可离线打开的 `dist/index.html` 和独立 SKU 入口。单文件离线副本使用发布时内置的开通配置。GitHub Pages 和本地源文件入口可重新读取开通数据。
