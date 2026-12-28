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

![图片展示的是Go语言官方下载页面，标题为“All releases”。页面说明下载适合系统二进制文件后，请遵循安装说明。若从源码构建，需遵循源码安装说明。还提供了Go 1.13及之后版本的下载链接，包括Windows、macOS（ARM64、x86-64）、Linux等不同操作系统及架构的安装包，如go1.23.4.windows-amd64.tar.gz、go1.23.4.darwin-amd64.pkg等，还列出了SHA256校验和。该图片与文档中“1.安装Golang”部分内容相关，直观呈现了Go语言官方安装包的下载情况。](/images/Se4ob4I8IohfDQx5yoMcIHi8nqd.webp)

打开 [https://go.dev/doc/install ](https://go.dev/doc/install)可以看到各个系统下的安装介绍

![图片展示了Go语言在Linux系统下的安装步骤。步骤1先删除/usr/local/go文件夹，再将下载的go1.23.4.linux-amd64.tar.gz解压到该目录；步骤2将/usr/local/go/bin添加到PATH环境变量；步骤3通过$ go version命令验证安装；步骤4确认命令输出安装版本。此图与文档中1.1 Linux安装方式部分内容对应，直观呈现了安装操作流程。](/images/B9JFbEjOmoKntAxfChlcuzTZnip.webp)

### **1.1 Linux 安装方式**

1. 下载安装包下载安装包到当前目录，这里以go1.22.10为例

```Plaintext
wget https://go.dev/dl/go1.22.10.linux-arm64.tar.gz
```

1. 将go压缩包解压到指定目录,Linux环境下一般解压到/usr/local目录下

```Plaintext
rm -rf /usr/local/go && tar -C /usr/local -xzf go1.16.2.linux-amd64.tar.gz
```

1. 设置环境变量PATH  
Linux下有两个文件可以配置环境变量，/etc/profile文件配置所有用户生效；\$HOME/.profile对当前用户生效，为了简单起见，选择/etc/profile配置就可以了。  
当然如果
2. 根据自己的情况自行选择一个文件打开，添加如下两行代码，保存退出。

```Plaintext
export PATH=$PATH:/usr/local/go/bin
```

1. 检查Go版本

检查Go的版本，如果执行上述命令能够成功显示go的版本，则说明Go环境安装成功

### **1.2 Mac安装**

Mac系统下的安装就很简单了，直接选择对应版本的安装包，图形界面下直接点击下一步可视化安装就好了

![图片展示的是Go 1.22.10版本在MacOS系统下的安装包信息。其中，红色框突出显示的“go1.22.10.darwin-arm64.pkg”是ARM64架构的Installer安装包，大小为65MB。该图片与文档中“1.2 Mac安装”部分内容相关，用于说明Mac系统安装Go时，可选择对应版本的安装包，此图直观呈现了可选的安装包类型及具体信息，帮助用户进行安装操作。](/images/C8ZRbOILkoP6ekxy60Vc8FuznTg.webp)

### **1.3 Windows安装**

Windows系统的安装和Mac一样简单，也是直接点击安装包进入安装界面，图形话安装即可。

![图片展示了Go 1.22.10版本在Windows x86 - 64架构下的安装文件信息。其中，红色框突出显示了文件名为“go1.22.10.windows-amd64.msi”的Installer文件，大小为60MB。该图片与文档中“1.2 Windows安装”部分内容相关，用于说明在Windows系统下安装Go时，可选择此文件进行图形化安装，是Windows系统安装Go的安装包示例。](/images/WRbjbA0H0oFdIjx7fQ3c25jmngh.webp)

### **1.4 GOPROXY设置**

Go1.14版本之后，推荐使用go mod模式来管理依赖，GOPROXY是Go语言官方提供的一种通过中间代理商来为用户提供依赖包下载服务的方式，它的值是一个以英文逗号","分割的 Go module proxy 列表。  
它的默认值是： [https://proxy.golang.org ](https://proxy.golang.org/),direct，但是在国内可能会存在下载慢或者无法访问的情况，所以我们需要换一个PROXY，这里推荐使用 [https://goproxy.cn ](https://goproxy.cn/)。执行以下命令更改GOPROXY设置即可

```Plaintext
 go env -w GOPROXY=https://goproxy.cn,direct
```

注意, 后面有两个选项：direce和off。设置为 "off" 表示禁止Go在后续操作中使用任何Go module proxy，"direct" 为特殊指示符，表示Go模块下载的备选方案或回退选项，这里配置了direct后，  
当下载依赖包时，首先从代理站点 https://proxy.golang.org处进行下载 ，如果下载失败，则会回退到direct，直接从代码源下载，所以一般最后逗号后都会加上direct。  
设置完GOPROXY之后，通过 `go env` 命令查看

![图片展示的是在Linux系统下使用`go env | grep GOPROXY`命令查看GOPROXY环境变量值的结果。命令执行后显示GOPROXY变量值为`https://goproxy.cn,direct`，其中`https://goproxy.cn`为代理站点，`direct`为特殊指示符，表示当下载依赖包时，首先从代理站点下载，若下载失败则回退到direct从代码源下载。该图片与上文设置GOPROXY为`https://proxy.golang.org,direct`的内容相呼应，直观呈现了设置后的环境变量值。](/images/FeLUbBaV6o0MUaxEkYqcYQeEnBg.webp)

### **1.5 GOPRIVATE设置**

前面的GOPROXY设置后，G程序拉取依赖都会走代理，有时候我们的程序开发需要拉取一些内部的私有依赖，比如公司或者小组内开发的公共组件，这些依赖没有对外公开，在外部的代理站点拉取不到。  
我们希望可以不走代理，直接下载。所以就需要配置GOPRIVATE环境变量。比如配置了以下GOPRIVATE

```Plaintext
go env -w GOPRIVATE="*.gitee.cn"
```

那么Go程序在拉取gitee.cn上的依赖包，就会绕过代理直接下载，不会去GOPROXY中的代理站点下载；而其他的依赖包则会去GOPROXY中的代理站点下载.  
设置完GOPROXY之后，通过 `go env` 命令查看

![图片展示了在Linux系统下使用`go env | grep GOPRIVATE`命令查看GOPRIVATE环境变量设置的结果。命令执行后，显示GOPRIVATE变量值为“*.gitee.cn”，表明Go程序在拉取gitee.cn上的依赖包时会绕过代理直接下载，而其他依赖包则会去GOPROXY中的代理站点下载。该图片与文档中介绍GOPRIVATE设置的内容相关，直观呈现了设置后的变量值情况。](/images/SG14b9eCDo8V22xzwQMcm8PlnTe.webp)

## **2. Go开发编辑器**

### **2.1 Goland安装**

Go语言推荐使用GoLand在本地进行开发，Goland是Jetbrains家族出品，有强大的Plugin，代码跳转，自动格式化，错误检测等用起来都十分方便

GoLand下载官网地址: [https://www.jetbrains.com/go/download/， ](https://www.jetbrains.com/go/download/%EF%BC%8C)根据操作系统选择对应包下载安装即可

![图片展示的是GoLand下载页面。页面上方有JetBrains标志及导航栏。中间部分有“Download GoLand”标题，下方有“Windows”“macOS”“Linux”三个下载选项，当前选中“macOS”。下方还有“Download”按钮及“dmg (Apple Silicon)”选项，提示选择Intel或Apple Silicon的安装器。页面还提供了系统要求、安装说明、第三方软件等信息链接。该图片与文档中“2.1 Goland安装”部分内容相关，直观呈现了GoLand的下载界面。](/images/KLDKbSZIKojvJqxG6Wicv2dGnde.webp)



### **2.2 Goland设置**

#### **2.2.1 设置GOROOT**

在安装完Goland后，首先需要设置GOROOT，用来编译运行Go代码。在Goland的settings配置起来十分方便。打开Settings → Go → GOROOT设置即可

![图片展示了在Goland中设置GOROOT的操作界面。在左侧列表中选中“GOROOT”，右侧显示了Go 1.20.6的相关路径信息，路径为“/Users/xxx/go” （xxx为用户名示例），路径部分被红色框线突出显示。这与文档中“2.2.1设置GOROOT”部分的内容对应，说明在安装完Goland后，可通过打开Settings→Go→GOROOT进行设置，用于编译运行Go代码，此图直观呈现了设置GOROOT时的界面及路径选择情况。](/images/BWklb2cozoemcIxXiitc6GqNnUb.webp)

#### **2.2.1 设置Go Modules**

Go1.14版本之后，Go项目推荐使用Go Modules来管理依赖，在Goland中要使用Go Modules，同样要把Go Modules设置开启，打开Settings → Go → Go Moudles，勾选打开即可

![图片展示了GoLand中设置Go Modules的界面。左侧菜单栏选中“Go Modules”，右侧设置窗口中“Enable Go modules integration”选项被红色框突出显示。该图片与文档中“2.2.1设置Go Modules”部分内容对应，用于说明在Goland中开启Go Modules设置的操作步骤，即打开Settings → Go → Go Modules，勾选“Enable Go modules integration”即可。](/images/Ks4wbK4KaoFNj2xQ7blcuWeNnBd.webp)

## **3. 第一个Go程序**

按照惯例，环境搭建好之后，我们就来创建第一个Go程序：Hello World

### **3.1 命令行方式**

1. 首先创建一个空的文件夹hello
2. 进入到hello文件夹，将该文件夹初始化为一个go module项目

```Plaintext
cd hello
go mod init hello
```

执行完上述命令后，可以看到在hello文件夹下多出了一个go.mod文件，内容如下

![图片展示了在命令行中创建Go项目hello的相关操作及结果。首先执行`go mkdir hello`创建hello文件夹，接着`go cd hello`进入该文件夹，然后运行`go mod init hello`初始化为go module项目，显示创建新go.mod模块hello。最后执行`ll`列出文件夹内容，可见go.mod文件，其权限为-rw-r--r--，大小22B，创建于1月12日17:57。此图片与上文创建空文件夹hello、初始化为go module项目等内容对应，直观呈现操作结果。](/images/U8DUbB7U9ozHpvxRJswczQYBnUg.webp)

可以查看下go.mod的文件内容，第一行表示module名为hello，go的版本为1.20

![图片展示了在命令行中执行“cat go.mod”命令后的输出结果。输出内容为“module hello”和“go 1.20”，表明当前目录下的hello文件夹被初始化为一个go module项目，且go的版本为1.20。该图片与上文“进入到hello文件夹，将该文件夹初始化为一个go module项目”及“执行完上述命令后，可以看到在hello文件夹下多出了一个go.mod文件，内容如下”相呼应，直观呈现了go.mod文件内容，帮助理解Go环境搭建中模块初始化的相关操作。](/images/K6ubbyIjeojuT3xewuecNNmPnNe.webp)

1. 在hello文件夹创建一个main.go文件，文件内容如下：

```Plaintext
package main  // 声明 main 包，表明当前是一个可执行程序

import "fmt"  // 导入内置 fmt 包

func main(){  // main函数，是程序执行的入口
        fmt.Println("Hello World!")  // 在终端打印 Hello World!
}
```

1. 在当前目录下执行以下命令，直接运行程序

可以看到终端输出hello world。

![图片展示了在命令行中 addCriterion addCriterionId](/images/MDtfbKb0CoF30xx98gTck6vxnAe.webp)

1. 也可以直接编译工程，然后在执行。在当前hello目录下执行

执行完会成成一个二进制的可执行文件hello,然后执行以下命令直接运行

同样可以看到终端输出hello world。

![图片展示了在终端执行Go程序的相关操作及结果。先是执行“go build”命令编译程序，接着执行“ll”列出当前目录文件，显示了go.mod、hello、main.go三个文件的权限、拥有者、大小和时间等信息。之后执行“./hello”运行hello程序，终端输出“Hello World!”。该图片与上文介绍在当前hello目录下执行命令生成二进制可执行文件hello，然后直接运行的内容相呼应，直观呈现了运行结果。](/images/ZCoYbc6ExotOQgxvUo4cHGVEngX.webp)

### **3.1 Goland方式**

#### **3.1.1 新建Go项目**

打开Goland应用，或者事在已经打开的Goland的最上方选择File → New → Project， 继而弹出New Project设置向导：

![图片展示的是Goland应用中新建Go项目时的New Project设置向导界面。在Location栏，显示了项目路径及项目名，具体为“/Users/ y/code/go/hello1”，其中“hello1”是项目名。GOROOT栏显示Go版本为1.20.6，路径为“/usr/local/go”。界面右下角有“Create”按钮。该图片与上文“3.1.1新建Go项目”内容相关，直观呈现了使用Goland新建Go项目时设置项目路径等信息的操作界面。](/images/UruNb6uvjoAHdkxV5qMcOIqjn0f.webp)

点击create创建完成，注意使用Goland创建完项目后，项目下自动就有go.mod文件

![图片展示了在Goland中新建Go项目后的界面。左侧Project栏显示“hello1”项目，其中“go.mod”文件被选中。右侧是“go.mod”文件内容，显示“module hello1”和“go 1.20”。该图片与上文“3.1.1新建Go项目”内容相关，直观呈现了使用Goland创建项目后，项目下自动生成的go.mod文件情况，帮助理解Go环境搭建中新建项目后的文件结构。](/images/MeRBbDpGaouyRFxlblgcdN7Hnsd.webp)

接着新建hello1.go文件，代码如下

```Plaintext
package main

import "fmt" // 导入内置 fmt 包

func main() { // main函数，是程序执行的入口
        fmt.Println("Hello World!") // 在终端打印 Hello World!
}
```

然后直接点击运行，即可看到运行结果，打印出Hello World。

![图片展示了在Goland中新建的hello1.go文件代码界面。左侧是项目结构栏，显示了hello1项目及其中的go.mod和hello1.go文件。右侧是代码编辑区域，代码中导入了fmt包，定义了main函数，该函数在终端打印“Hello World!”。图片中红色框突出显示了代码编辑区域中main函数的起始位置。此图与上文“新建hello1.go文件，代码如下，然后直接点击运行，即可看到运行结果，打印出Hello World”的内容对应，直观呈现了代码示例。](/images/L0vBbQ8HmoGIpYxIcGVcyvAin7e.webp)

#### **3.1.2 导入已有Go项目**

如果你本地已有Go项目代码，只需在主菜单选择File → Open，打开你的项目目录即可。比如我们打开刚刚命令行方式常见的hello工程

![图片展示的是在Goland中导入已有Go项目时的文件选择界面。左侧为文件夹导航栏，显示Favorites、Recents等分类。右侧是文件浏览区域，当前选中“hello”文件夹，其下有“hello”和“hello1”两个文件夹，以及“go.mod”“hello”“main.go”三个文件。右下角有“Cancel”和“Open”按钮。该图片与文档中“3.1.2导入已有Go项目”部分内容对应，直观呈现了在Goland中打开已有Go项目目录的操作界面。](/images/KtorbxTbjoTZJVxRRW5c5o29ny5.webp)

同样可以直接运行，打印出Hello World

![图片展示了在Goland中新建的Go项目“hello”下的文件结构及代码内容。左侧是项目结构，包含“hello”文件夹，其中“go.mod”和“hello”文件夹下有“main.go”文件。右侧是“main.go”代码，包含“package main”声明包、导入“fmt”包、定义“func main()”函数及在终端打印“Hello World!”的代码。该图片与上文“3.1.1新建Go项目”中新建hello1.go文件的代码示例相呼应，直观呈现了代码内容。](/images/WsYvbgNO1oSakoxv2TJcoWg0nlb.webp)
