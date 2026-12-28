---
title: "docker安装教程"
description: "用户管理系统 项目所用组件：mysql，redis 项目所用框架：gorm，gin 开发工具推荐：goland 已实现功能： 前端： 用户注册，用户登陆，修改昵称，上传头像 后端： 用户注册，登录，登出 待实现功能： 前端： 用户注销 …"
pubDate: 2026-12-22
category: "工具与环境"
tags: [MySQL]
draft: true
---
项目所用组件：mysql，redis

项目所用框架：gorm，gin

开发工具推荐：goland



**已实现功能：**

**前端：**

用户注册，用户登陆，修改昵称，上传头像

**后端：**

用户注册，登录，登出



**待实现功能：**

**前端：**

用户注销

**后端：**

上传用户头像，用户注销

# docker安装教程

https://yeasy.gitbook.io/docker_practice/install

# **mysql环境搭建**

本地或者开发机(云服务器)上推荐使用docker做好环境搭建

ps:强烈推荐使用docker，特别是macos环境下，不然会遇到db连接ip(0.0.0.0)问题和root权限问题

假设本地搭建的mysql提供的服务为:

HOST: 本地

宿主机端口: 8086

容器内mysql端口：3306

容器名：camps_mysql

DB_NAME：camps_user

mysql用户：root

mysql密码：123456

tips：后面我们连接数据库时只需要通过mysql客户端连接开发机的ip和端口就可以访问mysql了

确保开发机上安装了docker，打开终端

1. 用docker启动一个mysql容器

```Shell
docker run --name camps_mysql -e MYSQL_ROOT_PASSWORD=123456 -d -e MYSQL_DATABASE=camps_user -p 8086:3306 mysql:8.0
```

1. 查看mysql容器是否启动

```Shell
docker ps
```

![图片展示了在终端中使用docker ps命令查看容器列表的界面。其中，容器ID为0e913b2c5a39的容器，IMAGE为docker.io/library/mysql:8.0，COMMAND为mysqld，STATUS为Up，PORTS显示宿主机端口8086映射到容器内3306端口，NAMES为camps_mysql。该图片与上文“查看mysql容器是否启动”内容相关，直观呈现了查看容器状态的操作结果，辅助说明了如何确认mysql容器是否成功启动。](/images/Wm9LbRz2eocJCYxKkl1cwRZWnzg.webp)

1. 登入容器内的mysql

```Shell
docker exec -it camps_mysql mysql -D camps_user -uroot -p123456
```

![图片展示的是在终端中使用docker启动mysql容器的命令执行结果。命令为“docker run -it --network=host mysql:8.0 mysql -h 0.0.0.0 camps_user -P 8086 -u root -p”，执行后进入mysql命令行界面，显示欢迎信息，包括MySQL版本、版权信息等，还提示了帮助命令及当前输入语句的清除方式。该图片与上文介绍的使用docker启动mysql容器并查看容器是否启动的内容相关，直观呈现了操作结果。](/images/UZVYbWT6GoZoRpxRORCcHpt8nGc.webp)

1. 创建用户表：

```SQL
use camps_user;
CREATE TABLE IF NOT EXISTS t_user(
   `id` INT NOT NULL AUTO_INCREMENT,
   `name` VARCHAR(100) NOT NULL,
   `age` int NOT NULL,
   `gender` VARCHAR(30) NOT NULL,
   `password` varchar(255) NOT NULL DEFAULT '',
   `nickname` varchar(100) NOT NULL DEFAULT '',
   `head_url` varchar(1024) NOT NULL DEFAULT '',
   `create_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
   `creator` VARCHAR(100) NOT NULL DEFAULT '',
   `modify_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '最后一次修改时间',
   `modifier` VARCHAR(100) NOT NULL DEFAULT '',
   PRIMARY KEY ( id )
);
```

1. 查看表

```SQL
show tables;
```

![图片展示的是在mysql客户端执行命令查看表的结果。在mysql提示符下输入“show tables;”后，执行结果显示了两个表，分别是“Tables_in_camps_user”和“t_user”，并提示有1行记录，用时0.01秒。该图片与文档中“mysql环境搭建”部分相关，用于说明在搭建好的mysql环境中，通过mysql客户端连接开发机ip和端口后，可查看表信息，以确保数据库表创建成功。](/images/GzxnbL0nloHii9x6dyiceAZSn0d.webp)

# mysql可视化工具

推荐使用mysql可视化工具，来管理我们的数据表，有自己熟悉的可视化工具也可以使用，这里推荐navicat

      下载地址： https://navicat.com.cn/download/navicat-for-mysql

       下载完直接安装即可

1.  建立连接，选择mysql

       

![图片展示了Navicat for MySQL的界面。界面上方有“数据库”“数据表”“查询”等标签，其中“数据库”标签被红色框突出显示。左侧有“连接”“数据库”“数据表”等选项，其中“连接”选项被红色框突出显示。该图片与文档中“建立连接，选择mysql”内容相关，用于指导用户在Navicat for MySQL中建立连接时，选择“数据库”标签下的“连接”选项，以连接MySQL数据库。](/images/LZ0VbpCVBokqMJx3JWNc2v9unUf.webp)

![图片 addCriterion addCriterion图片 addCriterion图片展示了Navicat for MySQL中 addCriterion](/images/RUVzb0CpFoaZcWx7A5pc0FDJnIb.webp)

1. 查看数据，连接成功后，可以看到我们在第一节mysql环境搭建建立的user表首选docker redis镜像搭建redis环境8089为宿主机端口，6379为容器端口

   ![图片展示的是Navicat for MySQL软件界面，显示了名为“my_camps”的数据库下的“t_user”表内容。界面左侧为数据库结构导航栏，右侧是表数据展示区域，包含id、name、age、gender等字段及对应数据。下方SQL编辑区有“SELECT * FROM `my_camps`.`t_user` LIMIT 0,1000”的SQL语句。该图与文档中“建立连接，选择mysql”后查看user表的内容相关，直观呈现了连接成功后user表的显示情况。](/images/IQ1Xb9JWzoKVsdxPNc3cQysgn8b.webp)

   # redis环境搭建

   ```Shell
   # 启动redis服务
   docker run --name camps_redis -d -p 8089:6379 redis:6.2-rc2
   ```

![图片展示的是在开发机上验证redis是否ok时，使用docker run命令启动redis容器的终端操作界面。命令中`--name camps_redis`为容器名称，`-d`表示以守护进程方式运行，`-p 6379:6379`将宿主机的6379端口映射到容器的6379端口，`redis:6.2-rc2`为redis镜像版本。界面显示了容器启动的相关信息，如尝试从docker.io/library/redis:6.2-rc2拉取镜像等，最终提示成功拉取镜像。](/images/A8XEb0GwOoRDIFxfd4Rcv23anQf.webp)

```Bash
# 查看已启动容器
docker ps 
```

![图片展示的是在开发机上验证redis是否ok时，通过执行`docker ps`命令查看容器列表的输出结果。其中红框突出显示了容器id为`eb99767a7eba`的redis容器信息，其状态为“Up 2 hours ago”，端口映射为`0.0.0.0:8089->6379/tcp`，名称为`camps_redis`。该图片与上下文紧密相关，上下文提到在开发机上验证redis是否ok时，需在命令行中输入`docker exec -it eb99767a7eba redis-cli -h 0.0.0.0 -p 6379`，此图即为执行该命令后的结果展示。](/images/N1WWb0s7poZ6GSxZjT9cdDNSnsg.webp)

在开发机上验证redis是否ok

```Shell
# 本地测试redis服务是否ok
docker exec -it <CONTAINER ID> redis-cli -h 0.0.0.0 -p 6379
```

这里的`<CONTAINER ID>`为上图中红框标注出的启动的redis的容器id

![图片展示的是在开发机上验证redis是否ok的操作界面。命令为“docker exec -it eb99767a7eba redis-cli -h 0.0.0.0 -p 6379”，执行后显示“Emulate Docker CLI using podman. Create /etc/containers/nodocker to quiet msg.”，并进入redis命令行界面，提示“0.0.0.0:6379>”。该图片与文档中“首选docker redis镜像搭建redis环境，在开发机上验证redis是否ok”的内容相关，用于说明验证redis环境是否正常运行的操作步骤及结果。](/images/MF0SbmFZjoOuKpxXZoQcm3z3nNb.webp)

# 工程本地部署

## 代码下载

代码仓库：git@github.com:Percygu/user_system.git

## 工程环境配置

1. 配置文件里配置mysql和redis主机

![图片展示了工程本地部署中配置文件里配置mysql和redis主机的代码界面。左侧是工程目录结构，右侧是配置文件内容。其中，mysql配置部分有红色框标注的“host: “0.0.0.0” # host”和“port: 8089”等参数，redis配置部分有“host: “0.0.0.0” # host”和“port: 6379”等参数。图片与上下文的关系是，直观呈现了配置文件里配置mysql和redis主机的代码示例，帮助理解配置内容。](/images/M2vxb3bM6ohDwGxlKmIcKzU6nMb.webp)

1. 用goland打开下载的工程，配置configurations

![图片展示了在Goland中配置工程运行环境的界面。左侧是工程目录结构，显示了user_system、user_system_test等文件夹及其中的文件。右侧是运行配置窗口，突出显示了“Edit Configuration”选项。该图片与文档中“工程本地部署 - 工程环境配置 - 用goland打开下载的工程，配置configurations - 填写各个参数 - Run kind改成file，files改成main.go所在路径，再运行”的内容相关，用于指导用户在Goland中进行相关配置操作。](/images/OmB8bNQJCoY3Kix1quqclL0snzb.webp)

1. 填写各个参数

> 忽略下面那个图，Run kind改成file，files 改成main.go所在路径，再运行

![图片展示了在Goland中配置工程运行的界面。左侧红框标注处为“Run/Debug Configurations”选项，右侧红框标注处分别为“Name”输入框、Package、Package path、Working directory、Module等配置项，其中Module处显示“user_system”。该图片与文档中“工程本地部署 - 用goland打开下载的工程，配置configurations - 填写各个参数”内容对应，用于指导用户在Goland中配置运行参数，如填写运行名称、选择运行类型、设置运行路径等，以运行工程。](/images/YQuDbQA9powLEcxYB0wckZvUnEe.webp)

1. 运行工程

![图片展示了在goland中打开的user_system工程界面。左侧是工程目录结构，包含controllers、models、services等文件夹及相应文件。右侧是代码编辑区域，显示了user.go文件内容，其中包含user结构体定义、User表结构体定义、User表字段定义等代码。该图片与文档中“工程本地部署 - 用goland打开下载的工程，配置configurations - 填写各个参数 - 忽略下面那个图，Run kind改成file，files改成main.go所在路径，再运行 - 运行工程”步骤相关，展示了运行前的工程代码状态。](/images/AOuQbOlcIonK3IxpkEyccmSkn1e.webp)

1. 验证工程启动状态

浏览器输入：http://localhost:8080/ping，会收到server信息的响应

![图片展示了在浏览器中输入“http://localhost:8080/ping”后收到的server信息响应。响应内容为JSON格式，包含“app_name”为“user_system”、“version”为“v1.0.1”、“app_node”为“user_node”、“run_node”为“release”等信息。该图片与文档中“工程本地部署”部分的“验证工程启动状态”内容相关，通过此响应可验证工程是否成功启动。](/images/L72hbqGfToHLslx6nvccelZDn9b.webp)

查看工程控制台，会看到get请求

![图片展示了工程本地部署中用goland打开下载的工程后，配置configurations的界面。左侧是工程目录结构，右侧是代码编辑区域，显示了package main等代码。下方是终端界面，显示了运行命令及响应信息，如“GET /#?view=login”请求，还有“200 OK”状态码等。该图片与上文“用goland打开下载的工程，配置configurations，填写各个参数，忽略Run kind改成file，files改成main.go所在路径，再运行”的操作步骤相关，直观呈现了运行后的界面情况。](/images/LwrrbVlEMohzobxpgPscovZRnjf.webp)

1. 日志查看

对于项目工程中出现的错误可以打日志，在工程log目录文件下，检索对应日志，目前日志是按天保存，会保存5天的日志量

![图片展示了用户管理系统工程控制台的日志信息。红框突出显示了“server is up and running”的日志，表明工程已成功启动。下方还有GET请求的日志，如“GET /static/login.html”等。此外，还有部分GET请求的日志，如“GET /user/login”等。该图片与文档中“工程本地部署 - 验证工程启动状态”部分相关，通过查看控制台日志，可确认工程是否成功启动。](/images/GwLAbq3NNo2fXVxMvRTc9Wygndg.webp)

# 功能验证

1. 注册功能

本地工程运行之后，浏览器输入：http://localhost:8080/static/register.html

![图片展示的是用户管理系统中注册界面。界面上方有“用户管理系统”的标志。下方有“用户名”“密码”“昵称”“性别”“年龄”等输入框，分别对应“Enter Username”“Enter Password”“Enter NickName”“男”“女”“Enter Age”等提示信息。最下方有一个绿色的“注册”按钮。该图片与文档中“注册功能”部分对应，直观呈现了注册时所需填写的个人信息及操作按钮。](/images/V77FbLPqpo2LXFxAs1rc6Ejdnag.webp)

1. 登陆功能

注册成功之后会跳转到登陆界面：http://localhost:8080/static/login.html

![图片展示的是用户管理系统登陆界面。界面上方有一个带有绿色图案的椭圆形图标。下方有“用户名”和“密码”输入框，分别提示“Enter Username”和“Enter Password”。最下方有一个绿色的“登入”按钮。该图片对应文档中“登陆功能”部分，说明注册成功后会跳转到此登陆界面，用户需在此输入用户名和密码进行登陆操作。](/images/MgObbOH5Eo3c2vxvoEwcDEJFnUb.webp)

1. 修改昵称功能

点击昵称，修改昵称提叫，可修改用户昵称

![图片展示的是用户管理系统中修改昵称功能的界面。界面上方提示“你没有头像，可以上传一个”。中间有“选择文件”按钮，旁边是“上传”按钮。下方有“用户名”和“昵称”输入框，分别显示“zhangsan”和“zhangsan2”。底部有“修改昵称”和“登出”按钮。该图片与文档中“修改昵称功能”部分对应，直观呈现了修改昵称时的界面布局及可操作项。](/images/SDCrbpQzmoYqSaxrdBcc0Zgan2d.webp)

1. 登出功能

登陆之后点击登出，可以退出用户登录，退出登录成功又会跳转到登陆界面

![图片展示的是用户管理系统中用户信息修改界面。界面上方提示“你没有头像，可以上传一个”。中间有“选择文件”按钮，用于上传头像，右侧有“上传”按钮。下方有“用户名”和“昵称”输入框，分别显示“zhangsan”和“zhangsan2”。底部有“修改昵称”和“登出”按钮。该图片与文档中“修改昵称功能”部分对应，直观呈现了修改昵称时的界面样式及可操作项。](/images/CJMvbtIu8oWl7Txq5hXcNeS8nAb.webp)

# 项目需求

参照现有的功能实现，再实现两个功能：

1. 用户头像上传

![图片展示的是用户管理系统中用户头像上传界面。界面上方提示“你没有头像，可以上传一个”。中间区域有一个红色边框突出显示的区域，内有“选择文件”按钮和“上传”按钮。下方有“用户名”“昵称”输入框，分别显示“zhangsan”“zhangsan2”。最下方有两个绿色按钮，分别是“提交数据”和“退出”。该图片与文档中“用户头像上传”功能需求对应，直观呈现了上传头像的操作界面。](/images/JMDdbF715o7sQQxjvV1cuo88nzh.webp)

1. 用户注销



# 简历模板

### Gous

项目介绍：Gous 是基于Go开发的支持账号注册，账号登陆，账号注销的用户管理系统  
**个人职责：**

- 搭建服务：将整体框架分为 HTTP Server 和 TCP Server 模块，HTTP Server 负责处理HTTP请求，对用户数据进行简单处理并转发至TCP服务，TCP Server 处理HTTP服务转发的请求并访问MySQL和Redis
- 实现功能：使用Gin框架实现用户注册登录系统的功能，使用MySQL进行用户信息的存储
- 缓存优化：使用 Redis 作为缓存提高系统访问速度

**项目收获：**

- 熟悉了Golang Gin框架的使用、熟悉了Golang Gorm框架的基本操作、掌握了Redis缓存的应用
