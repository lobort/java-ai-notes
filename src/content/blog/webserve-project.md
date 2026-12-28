---
title: "Webserve服务器项目"
description: "很多学习C++技术栈的小伙伴都会选择做一个webserver项目来作为自己的校招或者求职项目，其实前几年确实是可以的，但近几年这个趋势有点愈演愈烈了，这使得是个学C++的人就会做这个项目，有点类似Java技术栈中的瑞吉外卖项目了，都慢慢…"
pubDate: 2026-12-22
category: "工具与环境"
tags: [面试]
draft: true
---
# Webserve服务器项目

## 1、前言

很多学习C++技术栈的小伙伴都会选择做一个webserver项目来作为自己的校招或者求职项目，其实前几年确实是可以的，但近几年这个趋势有点愈演愈烈了，这使得是个学C++的人就会做这个项目，有点类似Java技术栈中的瑞吉外卖项目了，都慢慢变成烂大街的那种项目了。



webserver项目与瑞吉外卖项目类似，**可以学，可以用来练手学习**，但不适合作为第一个项目往简历上写，但是可以作为第二第三个项目，**切记切记**！



## 2、学习资料（推荐）

这里推荐牛客网的webserver学习视频，以前是收费的，现在是免费就可以看了

链接：https://www.nowcoder.com/courses/cover/live/504

![图片展示的是牛客网C++高薪求职项目中Linux高并发服务器开发课程的页面。页面上方有课程名称及“进入课程”按钮，下方列出授课方式为录播视频+社群交流+答疑辅导，开课时间是随到随学，适合人群为学习C++开发技术和简历上缺乏高质量、有价值项目的学生，课程时长2400分钟。页面还设有课程介绍、讲师介绍、课程提纲、常见问题、最近正在学等导航栏。该图片与文档中推荐牛客网webserver学习视频的内容相关，直观呈现了课程相关信息。](/images/BAelb16nhoUGXGxbEk2cEo9ynMd.webp)



牛客的这个项目全程是视频讲解的形式，此外建议你在学习的过程留意一下前面几届在评论区留下的评论。 

![图片展示的是牛客网的webserver学习视频课程界面。界面左侧有“首页”“教室”“提问答疑/交流”“课程说明”等导航栏。右侧显示课程进度为0%，并有“课程介绍”“Linux系统编程入门”“Linux多进程开发”等章节，每个章节下有多个子节，如“1.1 Linux开发环境搭建”“1.2 GCC(1)”等，部分子节有“选修”标识。该图片与文档中推荐牛客网webserver学习视频的内容相关，直观呈现了课程的学习结构。](/images/CIx6bhMTVobqXXxIu74cDUG1nAd.webp)

![图片展示的是牛客网Webserver学习视频课程评论区部分内容。上方评论显示“明白了 本课程主要是对Web服务器开发的各个基础知识进行讲解 最后一章快速搭建起来我们的Web服务器项目”，下方评论有“有推荐的参考资料吗？”“为他看不了？没有任何画面？”等，还有用户提问“使用电脑网页才行”。图片与上下文的关系是，通过展示评论区内容，说明学习过程中可留意前面几届在评论区留下的评论，为学习者提供参考。](/images/AXlQb8nUKovU72x0YfXcMmXbnAe.webp)



## 3、成型demo



这里我把自己当初写的C语言版本的Webserve项目贴一下

地址：https://github.com/forthespada/MyPoorWebServer



请严格按照下面步骤进行编译

#### **1、编译准备工作**

文件夹中的 post.html 以及 post.cgi 文件需要一定的权限才可以执行。

所以需要先进行权限给予。

第一步、克隆项目并给予足够权限，打开命令行依次输入下述命令：

```C++
git clone  https://github.com/forthespada/MyPoorWebServer

cd  httpdocs

sudo chmod 600 test.html

sudo chmod 600 post.html

sudo chmod +X post.cgi
```

在进行sudo命令时，需要输入Linux下的sudo命令。

如下图所示：

![图片展示了在Linux系统终端中对Webserve服务器项目相关文件进行操作的命令行界面。用户名为sh，位于node1节点，路径为~/code/MyPoorWebServer/httpdocs。依次执行了进入httpdocs目录（cd httpdocs）、修改test.html权限为000（sudo chmod 000 test.html）、修改post.html权限为000（sudo chmod 000 post.html）、为post.cgi添加可执行权限（sudo chmod +X post.cgi）等命令。该图片是项目成型demo部分的展示内容，直观呈现了项目相关文件的权限设置操作过程。](/images/SgS6bczziop08axZV4JcEivjneb.webp)

如果忘记自己设置的sudo密码，可以按照如下教程进行密码重置：[sudo密码重置](https://blog.csdn.net/TravisPan/article/details/88682529?utm_medium=distribute.pc_aggpage_search_result.none-task-blog-2~aggregatepage~first_rank_v2~rank_aggregation-1-88682529.pc_agg_rank_aggregation&utm_term=linux%E5%BF%98%E8%AE%B0sudo%E5%AF%86%E7%A0%81&spm=1000.2123.3001.4430)



#### **2、编译执行**

依次输入下述命令即可。

```C++
cd  ../

make

./myhttp
```

#### **3、整体过程图**



1、项目默认端口号是6379，如像下图地址栏所示，默认显示的界面是是test.html界面。

2、运行成功后默认显示的为test.html界面，同时同一路径下还有 post.html界面，可以将地址栏的“**test.html**”改成“**post.html**”来进行查看。

![图片展示了Webserve服务器项目运行成功后的界面。上方标题栏显示“Test”和“POST”，地址栏显示“192.168.78.128:6379”。界面内容为“Hello,My name is Song Hao, i am testing~ this is my little webserver.”。该图片与文档中“2、运行成功后默认显示的为test.html界面，同时同一路径下还有post.html界面，可以将地址栏的‘test.html’改成‘post.html’来进行查看”内容对应，直观呈现了运行成功后的界面情况。](/images/IYmCbAJjAoGeKexFiiFckLQenkg.webp)

![图片展示的是Webserve服务器项目中运行成功后默认显示的post.html界面。界面上方有“注册信息”标题，下方有账号、密码输入框，以及体育、唱歌两个爱好选项，性别有男、女两个选项，还有自我介绍区域，地址为北京，底部有提交和重置按钮。该图片与文档中介绍运行成功后显示test.html和post.html界面的内容相关，直观呈现了post.html界面的样式和布局。](/images/F1M1bJcMsoudQGxifr3cP6KonQg.webp)

![图片展示了Webserve服务器项目中运行成功后的界面。上方显示“Your POST data:”及多个POST数据项，如user、password、singing等。下方是终端操作界面，显示了cd、make、./myhttp等命令执行过程，以及服务器运行在port 6379，新连接信息等。该图片与文档中“2、运行成功后默认显示的为test.html界面，同时同一路径下还有post.html界面，可以将地址栏的‘test.html’改成‘post.html’来进行查看”内容相关，直观呈现了运行成功后的界面情况。](/images/LWjhbNCTGogErXxZeu7cN0XtnLg.webp)

#### **4、整体框架图**

![图片展示了Webserve服务器项目中CGI脚本的运行流程。左侧为浏览器，通过Socket与服务器通信，服务器端有父进程和子进程。父进程接收浏览器请求，子进程执行CGI脚本。CGI脚本的输入输出分别通过cgi_input和cgi_output与系统内核交互，系统内核再与子进程通信。最后，CGI脚本的输出通过stdout传递给子进程，再经父进程返回给浏览器。该图与文档中介绍CGI脚本运行流程的内容相呼应。](/images/JIp1bTEL7oqfkwxNL5OcPfA8n3d.webp)

#### 5**、参考资料**

《TCPIP网络编程》-韩国-尹圣雨

《Linux高性能服务器编程》-中国-游双

[https://www.cnblogs.com/qiyeboy/p/6296387.html](https://www.cnblogs.com/qiyeboy/p/6296387.html)

[https://www.jianshu.com/p/18cfd6019296](https://www.jianshu.com/p/18cfd6019296)



## 4、简历项目介绍

![图片展示了2020年2月2日至4月的“基于Linux的轻量级多线程HTTP服务器”项目信息。项目开源于https://github.com/forthespada/MyPoorWebServer，应用技术为Linux、C++、Socket、TCP。项目描述为基于Linux的轻量级多线程Web服务器，实现快速地址再分配、get/post请求解析、多线程服务、双管道通信等功能。个人收获包括对HTTP服务过程、TCP网络编程的理解。该图片与文档中介绍的简历项目介绍部分对应，是对该项目的详细说明。](/images/QFIMbRESiobDqRxUfwYceNb9ncd.webp)
