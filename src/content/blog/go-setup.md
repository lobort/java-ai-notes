---
title: "Go环境搭建"
description: "Go语言可以运行在Linux，Windows以及Mac系统上，对于开发者而言，一般是在本地Windows或者Mac上开发，然后将Go服务部署到Linux上去运行，所以在安装上来说的话，会这三个平台的安装就可以了。 下面将分别介绍这三个平…"
pubDate: 2026-12-22
category: "工具与环境"
tags: [面试]
draft: true
---
# Go环境搭建

## **1. 安装Golang**

Go语言可以运行在Linux，Windows以及Mac系统上，对于开发者而言，一般是在本地Windows或者Mac上开发，然后将Go服务部署到Linux上去运行，所以在安装上来说的话，会这三个平台的安装就可以了。  
下面将分别介绍这三个平台的安装方式。Go语言官方安装包地址： [https://golang.org/dl/ ](https://golang.org/dl/)大家可以上去选择自己需要的版本，通常来说选择次新版本即可，下面的演示选择的是go1.22.10版本

![图片展示的是Go语言官方下载页面，标题为“All releases”。页面说明下载适合系统二进制文件后，请遵循安装说明。若从源码构建，需遵循源码安装说明。还提供了Go 1.13及之后版本的下载链接，包括Windows、macOS（ARM64、x86-64）、Linux等不同操作系统及架构的安装包，如go1.23.4.windows-amd64.tar.gz、go1.23.4.darwin-amd64.pkg等，还列出了SHA256校验和。该图片与文档中“1.安装Golang”部分内容相关，直观呈现了Go语言官方安装包的下载情况。](https://cdn.example.com/blog/install)可以看到各个系统下的安装介绍

![图片展示了Go语言在Linux系统下的安装步骤。步骤1先删除/usr/local/go文件夹，再将下载的go1.23.4.linux-amd64.tar.gz解压到该目录；步骤2将/usr/local/go/bin添加到PATH环境变量；步骤3通过$ go version命令验证安装；步骤4确认命令输出安装版本。此图与文档中1.1 Linux安装方式部分内容对应，直观呈现了安装操作流程。](https://cdn.example.com/blog/proxy.golang.org),direct，但是在国内可能会存在下载慢或者无法访问的情况，所以我们需要换一个PROXY，这里推荐使用 [https://goproxy.cn ](https://goproxy.cn/)。执行以下命令更改GOPROXY设置即可

```Plaintext
 go env -w GOPROXY=https://goproxy.cn,direct
```

注意, 后面有两个选项：direce和off。设置为 "off" 表示禁止Go在后续操作中使用任何Go module proxy，"direct" 为特殊指示符，表示Go模块下载的备选方案或回退选项，这里配置了direct后，  
当下载依赖包时，首先从代理站点 https://proxy.golang.org处进行下载 ，如果下载失败，则会回退到direct，直接从代码源下载，所以一般最后逗号后都会加上direct。  
设置完GOPROXY之后，通过 `go env` 命令查看

![图片展示的是在Linux系统下使用`go env | grep GOPROXY`命令查看GOPROXY环境变量值的结果。命令执行后显示GOPROXY变量值为`https://goproxy.cn,direct`，其中`https://goproxy.cn`为代理站点，`direct`为特殊指示符，表示当下载依赖包时，首先从代理站点下载，若下载失败则回退到direct从代码源下载。该图片与上文设置GOPROXY为`https://proxy.golang.org,direct`的内容相呼应，直观呈现了设置后的环境变量值。](https://cdn.example.com/blog/%EF%BC%8C)根据操作系统选择对应包下载安装即可

![图片展示的是GoLand下载页面。页面上方有JetBrains标志及导航栏。中间部分有“Download GoLand”标题，下方有“Windows”“macOS”“Linux”三个下载选项，当前选中“macOS”。下方还有“Download”按钮及“dmg (Apple Silicon)”选项，提示选择Intel或Apple Silicon的安装器。页面还提供了系统要求、安装说明、第三方软件等信息链接。该图片与文档中“2.1 Goland安装”部分内容相关，直观呈现了GoLand的下载界面。](https://cdn.example.com/blog/ 导入内置 fmt 包

func main(){  // main函数，是程序执行的入口
        fmt.Println("Hello World!")  // 在终端打印 Hello World!
}
```

1. 在当前目录下执行以下命令，直接运行程序

可以看到终端输出hello world。

![图片展示了在命令行中 addCriterion addCriterionId](https://cdn.example.com/blog/ 导入内置 fmt 包

func main() { // main函数，是程序执行的入口
        fmt.Println("Hello World!") // 在终端打印 Hello World!
}
```

然后直接点击运行，即可看到运行结果，打印出Hello World。

![图片展示了在Goland中新建的hello1.go文件代码界面。左侧是项目结构栏，显示了hello1项目及其中的go.mod和hello1.go文件。右侧是代码编辑区域，代码中导入了fmt包，定义了main函数，该函数在终端打印“Hello World!”。图片中红色框突出显示了代码编辑区域中main函数的起始位置。此图与上文“新建hello1.go文件，代码如下，然后直接点击运行，即可看到运行结果，打印出Hello World”的内容对应，直观呈现了代码示例。](https://cdn.example.com/blog/KtorbxTbjoTZJVxRRW5c5o29ny5.png

同样可以直接运行，打印出Hello World

![图片展示了在Goland中新建的Go项目“hello”下的文件结构及代码内容。左侧是项目结构，包含“hello”文件夹，其中“go.mod”和“hello”文件夹下有“main.go”文件。右侧是“main.go”代码，包含“package main”声明包、导入“fmt”包、定义“func main()”函数及在终端打印“Hello World!”的代码。该图片与上文“3.1.1新建Go项目”中新建hello1.go文件的代码示例相呼应，直观呈现了代码内容。](images/WsYvbgNO1oSakoxv2TJcoWg0nlb.png