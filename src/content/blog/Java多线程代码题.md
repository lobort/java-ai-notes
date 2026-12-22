---
title: "Java多线程代码题"
description: "面试有时候除了要求手撕算法之外，可能还会要求你现场手写多线程的代码题目，校招和社招都很常见，训练营给大家收集了真实面试中的 10+个代码题目，大家掌握起来，基本能应对面试的多线程手撕题了 如果赶时间的，至少掌握最高频三个问题： - 「写…"
pubDate: 2026-12-22
category: "Java 后端"
tags: [并发]
draft: true
---
# Java多线程代码题

<readonly-block type="isv"></readonly-block>

<callout emoji="🎹">
面试有时候除了要求手撕算法之外，可能还会要求你现场手写多线程的代码题目，校招和社招都很常见，训练营给大家收集了真实面试中的 10+个代码题目，大家掌握起来，基本能应对面试的多线程手撕题了
如果赶时间的，至少掌握最高频三个问题：
- 「写一个双线程轮流打印1-100」
- 「单例模式（要并发安全的版本）」
- 「生产者-消费者模式」
如果时间还比较多，还可以刷 leetcode 的：[leetcode 多线程手撕题目](https://leetcode.cn/problemset/concurrency/)
</callout>

## 写一个双线程轮流打印1-100

同题目：“2个线程，交替打印100的奇偶数”

以下是一个简单的Java双线程程序，其中一个线程打印奇数，另一个线程打印偶数。线程之间通过`wait()`和`notifyAll()`方法进行协调，以确保它们轮流打印数字。

```Java
public class AlternatePrinting {  
  
    private int currentNumber = 1; // 当前要打印的数字  
    private final Object lock = new Object(); // 用于同步的锁对象   
  
    public static void main(String[] args) {  
        AlternatePrinting ap = new AlternatePrinting();  
  
        // 创建并启动打印奇数的线程  
        Thread oddPrinter = new Thread(() -> ap.printNumbers(true));  
        oddPrinter.start();  
  
        // 创建并启动打印偶数的线程  
        Thread evenPrinter = new Thread(() -> ap.printNumbers(false));  
        evenPrinter.start();  
    }  
  
    /**  
     * 根据isOdd标志打印奇数或偶数  
     *   
     * @param isOdd 如果为true，则打印奇数；如果为false，则打印偶数  
     */  
    private void printNumbers(boolean isOdd) {  
        while (currentNumber <= 100) {  
            synchronized (lock) {  
                while ((isOdd && currentNumber % 2 == 0) || (!isOdd && currentNumber % 2 != 0)) {  
                    try {  
                        // 如果当前线程不应该打印，则等待  
                        lock.wait();  
                    } catch (InterruptedException e) {  
                        e.printStackTrace();  
                    }  
                }  
  
                if (currentNumber <= 100) {  
                    System.out.println("Thread " + (isOdd ? "Odd" : "Even") + " printed: " + currentNumber);  
                    currentNumber++; // 打印完一个数字后，将当前数字加1  
                    lock.notifyAll(); // 唤醒等待中的线程  
                }  
            }  
        }  
    }  
}
```



## 三个线程顺序打出1-100

为了改为3个线程交替打印1-100，我们需要对每个线程分配一个打印范围，例如，第一个线程打印3的倍数，第二个线程打印3n+1的数，第三个线程打印3n+2的数（其中n为非负整数）。同时，我们需要一种机制来确保三个线程能够交替执行。

以下是一个简单的Java程序，使用3个线程交替打印1到100的数字：

```Java
public class AlternatePrintingThreeThreads {  
  
    private int currentNumber = 1; // 当前要打印的数字  
    private final Object lock = new Object(); // 用于同步的锁对象  
    private int turn = 0; // 控制哪个线程应该打印的标志，0代表打印3n，1代表打印3n+1，2代表打印3n+2  
  
    public static void main(String[] args) {  
        AlternatePrintingThreeThreads ap = new AlternatePrintingThreeThreads();  
  
        // 创建并启动3个打印线程  
        Thread printer1 = new Thread(() -> ap.printNumbers(0));  
        Thread printer2 = new Thread(() -> ap.printNumbers(1));  
        Thread printer3 = new Thread(() -> ap.printNumbers(2));  
  
        printer1.start();  
        printer2.start();  
        printer3.start();  
    }  
  
    /**  
     * 根据turn的值打印对应范围的数字  
     *  
     * @param offset 0代表打印3n，1代表打印3n+1，2代表打印3n+2  
     */  
    private void printNumbers(int offset) {  
        while (currentNumber <= 100) {  
            synchronized (lock) {  
                while ((turn % 3) != offset) {  
                    try {  
                        // 如果当前线程不应该打印，则等待  
                        lock.wait();  
                    } catch (InterruptedException e) {  
                        e.printStackTrace();  
                    }  
                }  
  
                if (currentNumber <= 100 && (currentNumber - 1) % 3 == offset) {  
                    System.out.println("Thread " + (offset + 1) + " printed: " + currentNumber);  
                    currentNumber++; // 打印完一个数字后，将当前数字加1（由打印该数字的线程负责）  
                    turn = (turn + 1) % 3; // 更新打印标志  
                    lock.notifyAll(); // 唤醒等待中的线程  
                }  
            }  
        }  
    }  
}
```

在这个程序中，我们使用了`turn`变量来控制哪个线程应该打印。每个线程在打印前都会检查`turn`的值，如果不是自己的轮次，就会调用`wait()`方法进入等待状态。当一个线程打印完毕后，它会更新`turn`的值，并通过`notifyAll()`方法唤醒其他可能在等待的线程。



## 多线程问题：线程A，B、C，分别打印1、2、3，顺序执行10次

为了顺序执行10次打印任务，其中线程A打印1，线程B打印2，线程C打印3，我们可以使用一个共享的计数器来跟踪当前的打印轮次，并确保每个线程在正确的轮次中执行。

```Java
public class SequentialPrinting {

    private int count = 0; // 用来跟踪当前的打印轮次
    private final Object lock = new Object(); // 用于同步的锁对象

    public static void main(String[] args) {
        SequentialPrinting printer = new SequentialPrinting();

        // 创建并启动3个打印线程
        Thread threadA = new Thread(() -> printer.printNumber(1),"A");
        Thread threadB = new Thread(() -> printer.printNumber(2),"B");
        Thread threadC = new Thread(() -> printer.printNumber(3),"C");

        threadA.start();
        threadB.start();
        threadC.start();
    }

    private void printNumber(int numberToPrint) {
        for (int i = 0; i < 10; i++) {
            synchronized (lock) {
                while (count % 3 != numberToPrint - 1) {
                    try {
                        lock.wait(); // 如果不是该线程打印，则等待
                    } catch (InterruptedException e) {
                        e.printStackTrace();
                    }
                }

                if (count < 30) { // 确保只打印10轮
                    System.out.println("Thread " + Thread.currentThread().getName() + " printed: " + numberToPrint);
                    count++; // 增加计数器，进入下一轮打印
                    lock.notifyAll(); // 唤醒其他等待的线程
                }
            }
        }
    }
}
```

在这个程序中，`count`变量用来跟踪当前的打印轮次，并且确保每个线程在正确的轮次执行。每个线程都会检查`count`的值，如果当前轮次不是自己的，就会调用`wait()`方法进入等待状态。当一个线程打印完毕后，它会增加`count`的值，并通过`notifyAll()`方法唤醒其他可能在等待的线程。

注意，`count`变量的上限设置为30（10轮，每轮3个数字），以确保程序只执行10轮打印。每个线程都会检查这个条件，以避免超出所需的打印轮次。

此程序会按顺序（线程A、线程B、线程C）执行打印任务，每个线程打印自己的数字，总共进行10轮。



## 计数累加怎么线程安全，可以怎么实现，100个线程，每个线程累加100次

以下是一个简单的Java示例，演示了如何使用`AtomicInteger`来实现线程安全的计数累加。在这个示例中，我们将创建100个线程，并且每个线程将对计数器执行100次累加操作。

```Java
import java.util.concurrent.ExecutorService;  
import java.util.concurrent.Executors;  
import java.util.concurrent.TimeUnit;  
import java.util.concurrent.atomic.AtomicInteger;  
  
public class AtomicCounterDemo {  
  
    private static final AtomicInteger counter = new AtomicInteger(0);  
  
    public static void main(String[] args) throws InterruptedException {  
        // 创建一个固定大小为100的线程池  
        ExecutorService executor = Executors.newFixedThreadPool(100);  
  
        // 提交100个任务，每个任务执行100次累加 
        for (int i = 0; i < 100; i++) {  
            executor.submit(new Runnable() {  
                @Override  
                public void run() {  
                    for (int j = 0; j < 100; j++) {  
                        counter.incrementAndGet(); // 原子操作，线程安全  
                    }  
                }  
            });  
        }  
  
        // 关闭线程池，不再接受新的任务  
        executor.shutdown();  
        // 等待所有任务完成  
        executor.awaitTermination(1, TimeUnit.HOURS);  
  
        // 输出最终的计数值  
        System.out.println("Final count: " + counter.get());  
    }  
}
```

在这个示例中，我们定义了一个AtomicInteger类型的静态变量counter作为我们的计数器。incrementCounterHundredTimes方法包含了一个循环，它会使计数器递增100次。由于AtomicInteger的incrementAndGet方法是线程安全的，所以我们不需要额外的同步措施。

在main方法中，我们创建了一个拥有100个线程的线程池，并提交了100个任务，每个任务都会执行incrementCounterHundredTimes方法。在所有任务完成后，我们输出最终的计数值。由于每个线程都会将计数器增加100，所以最终的计数值应该是100 \* 100 = 10000。



## 线程交叉打印12A34B56C，多种实现方式（一个打印数字，一个打印字母）

**示例 1：使用`wait()`和`notifyAll()`**

```Java
public class CrossPrint {
    private static final Object lock = new Object();
    private static boolean printNumber = true; // 控制打印数字还是字母的标志

    public static void main(String[] args) {
        Thread printNumberThread = new Thread(() -> {
            for (int i = 1; i <= 52; i += 2) {
                synchronized (lock) {
                    while (!printNumber) {
                        try {
                            lock.wait();
                        } catch (InterruptedException e) {
                            e.printStackTrace();
                        }
                    }
                    System.out.print(i);
                    System.out.print(i + 1);
                    printNumber = false; // 切换打印标志
                    lock.notifyAll(); // 唤醒等待的线程
                }
            }
        });

        Thread printLetterThread = new Thread(() -> {
            for (char c = 'A'; c <= 'Z'; c++) {
                synchronized (lock) {
                    while (printNumber) {
                        try {
                            lock.wait();
                        } catch (InterruptedException e) {
                            e.printStackTrace();
                        }
                    }
                    System.out.print(c);
                    printNumber = true; // 切换打印标志
                    lock.notifyAll(); // 唤醒等待的线程
                }
            }
        });

        printNumberThread.start();
        printLetterThread.start();
    }
}
```

**示例 2：使用`ReentrantLock`和`Condition`**

```Java
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.Lock;
import java.util.concurrent.locks.ReentrantLock;

public class CrossPrintWithLock {
    private static final Lock lock = new ReentrantLock();
    private static final Condition printNumberCondition = lock.newCondition();
    private static final Condition printLetterCondition = lock.newCondition();
    private static boolean printNumber = true;

    public static void main(String[] args) {
        Thread printNumberThread = new Thread(() -> {
            lock.lock();
            try {
                for (int i = 1; i <= 52; i += 2) {
                    while (!printNumber) {
                        printNumberCondition.await();
                    }
                    System.out.print(i);
                    System.out.print(i + 1);
                    printNumber = false;
                    printLetterCondition.signal();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                lock.unlock();
            }
        });

        Thread printLetterThread = new Thread(() -> {
            lock.lock();
            try {
                for (char c = 'A'; c <= 'Z'; c++) {
                    while (printNumber) {
                        printLetterCondition.await();
                    }
                    System.out.print(c);
                    printNumber = true;
                    printNumberCondition.signal();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                lock.unlock();
            }
        });

        printNumberThread.start();
        printLetterThread.start();
    }
}
```





## 两个线程交替打印ABCD..Z字母，一个大写一个小写

目标输出：AbCdEfGhIjKlMnOpQrStUvWxYz

代码示例：

```Java
public class AlternatePrinting {

    private static final Object lock = new Object();
    private static char currentLetter = 'A';
    private static boolean printUpperCase = true; // true if uppercase should be printed, false for lowercase

    public static void main(String[] args) {
        Thread upperCasePrinter = new Thread(() -> printLetters(true));
        Thread lowerCasePrinter = new Thread(() -> printLetters(false));

        upperCasePrinter.start();
        lowerCasePrinter.start();
    }

    private static void printLetters(boolean isUpperCaseThread) {
        while (currentLetter <= 'Z') {
            synchronized (lock) {
                while (printUpperCase != isUpperCaseThread) {
                    try {
                        lock.wait();
                    } catch (InterruptedException e) {
                        e.printStackTrace();
                    }
                }
                if(currentLetter > 'Z'){
                    break;
                }

                if (isUpperCaseThread) {
                    System.out.print((char) currentLetter);
                } else {
                    System.out.print(Character.toLowerCase((char) currentLetter));
                }

                // Toggle the flag and move to the next letter
                printUpperCase = !printUpperCase;
                currentLetter++;


                // Notify all waiting threads
                lock.notifyAll();
            }
        }
    }
}
```



## 两个线程交替打印出a1b2c3.....z26

**示例代码：**

```Java
public class AlternatePrinting {

    private static final Object lock = new Object();
    private static int count = 1; // 用于计数，确定打印的字母和数字
    private static boolean printNumber = true; // 控制标志，true表示当前应该打印数字，false表示打印字母

    public static void main(String[] args) {
        // 创建并启动打印数字的线程
        Thread printNumberThread = new Thread(() -> {
            while (count <= 26) {
                synchronized (lock) {
                    while (!printNumber) {
                        try {
                            lock.wait(); // 等待，直到轮到打印数字
                        } catch (InterruptedException e) {
                            e.printStackTrace();
                        }
                    }
                    if (count <= 26) {
                        System.out.print(count);
                        count++;
                        printNumber = false;
                        lock.notifyAll(); // 唤醒其他线程
                    }
                }
            }
        });

        // 创建并启动打印字母的线程
        Thread printLetterThread = new Thread(() -> {
            while (count <= 26) {
                synchronized (lock) {
                    while (printNumber) {
                        try {
                            lock.wait(); // 等待，直到轮到打印字母
                        } catch (InterruptedException e) {
                            e.printStackTrace();
                        }
                    }
                    if (count <= 26) {
                        char letter = (char) ('a' + count - 1);
                        System.out.print(letter);
                        printNumber = true;
                        lock.notifyAll(); // 唤醒其他线程
                    }
                }
            }
        });

        // 启动线程
        printNumberThread.start();
        printLetterThread.start();
    }
}
```

这个demo中，我们使用了`Object`类的`wait()`和`notifyAll()`方法来控制两个线程的交替执行。`wait()`方法会使当前线程等待，直到其他线程调用`notifyAll()`方法唤醒所有在该对象上等待的线程。

我们使用`count`变量来跟踪打印的进度，`printNumber`标志来控制哪个线程应该打印。当一个线程打印完毕后，它会更改`printNumber`标志，并通过`notifyAll()`唤醒其他线程。这样，两个线程就可以交替执行，直到打印完`z26`。



## 两个线程，一个打印abcd，一个打印1234，需求交替打印出a1b2c3d4a1b2c3d4 ； 打印10轮

我们需要一个共享资源来控制线程之间的交替执行，并确保它们按顺序打印。以下是一个简单的Java示例，其中包含必要的同步机制以实现所需的交替打印：

```Java
public class AlternatePrintingDemo {  
  
    private static final Object lock = new Object();  
    private static int state = 0; // 0代表打印字母，1代表打印数字  
    private static int round = 0; // 记录当前打印的轮数  
  
    public static void main(String[] args) {  
        Thread printLetters = new Thread(() -> {  
            for (int i = 0; i < 40; i++) { // 总共需要打印40个字符（每个线程各20个）  
                synchronized (lock) {  
                    while (state != 0) {  
                        try {  
                            lock.wait();  
                        } catch (InterruptedException e) {  
                            e.printStackTrace();  
                        }  
                    }  
  
                    if (round < 10) {  
                        char letter = (char)('a' + (i % 4));  
                        System.out.print(letter);  
                        state = 1; // 切换到数字打印状态  
                        lock.notifyAll();  
                    }  
                }  
            }  
        });  
  
        Thread printNumbers = new Thread(() -> {  
            for (int i = 0; i < 40; i++) {  
                synchronized (lock) {  
                    while (state != 1) {  
                        try {  
                            lock.wait();  
                        } catch (InterruptedException e) {  
                            e.printStackTrace();  
                        }  
                    }  
  
                    if (round < 10) {  
                        int number = (i % 4) + 1;  
                        System.out.print(number);  
  
                        if ((i + 1) % 4 == 0) {  
                            round++; // 完成一轮打印，轮数增加  
                        }  
  
                        state = 0; // 切换到字母打印状态  
                        lock.notifyAll();  
                    }  
                }  
            }  
        });  
  
        printLetters.start();  
        printNumbers.start();  
    }  
}
```

在这个示例中，我们使用了一个`state`变量来控制哪个线程应该打印。`state`为0时，字母线程打印；`state`为1时，数字线程打印。我们还使用了一个`round`变量来跟踪已经完成的打印轮数。当达到10轮时，两个线程将停止打印。

注意，这个示例依赖于Java对象的内置锁（通过`synchronized`关键字实现）和等待/通知机制（通过`wait()`和`notifyAll()`方法实现）。这种方法确保了线程之间的正确同步，以实现交替打印。



## 假设有T1、T2、T3三个线程，你怎样保证T2在T1执行完后执行，T3在T2执行完后执行？

**方式一：只使用join**

```Java
public class ThreadJoinDemo {  
  
    public static void main(String[] args) {  
        Thread t1 = new Thread(new Task("T1"), "T1");  
        Thread t2 = new Thread(new Task("T2"), "T2");  
        Thread t3 = new Thread(new Task("T3"), "T3");  
  
        // 启动T1，但不启动T2和T3  
        t1.start();  
  
        try {  
            // 等待T1执行完毕  
            t1.join();  
            // T1执行完毕后，启动T2  
            t2.start();  
            // 等待T2执行完毕  
            t2.join();  
            // T2执行完毕后，启动T3  
            t3.start();  
            // 等待T3执行完毕  
            t3.join();  
        } catch (InterruptedException e) {  
            e.printStackTrace();  
        }  
  
        System.out.println("所有线程执行完成");  
    }  
  
    static class Task implements Runnable {  
        private String name;  
  
        public Task(String name) {  
            this.name = name;  
        }  
  
        @Override  
        public void run() {  
            System.out.println(name + " 开始执行");  
            try {  
                Thread.sleep((long) (Math.random() * 1000));  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println(name + " 执行完毕");  
        }  
    }  
}
```

在这个示例中，`Task`是一个实现了`Runnable`接口的类，它代表了一个可以被线程执行的任务。在`main`方法中，我们创建了三个线程`t1`、`t2`和`t3`，分别对应T1、T2和T3。我们首先启动`t1`，然后使用`t1.join()`等待它完成。一旦`t1`完成，我们启动`t2`并等待它完成，依此类推。这种方法确保了线程按照T1 -> T2 -> T3的顺序执行。



**方式二：使用join配合`CountDownLatch`的一个简单示例：**

```Java
import java.util.concurrent.CountDownLatch;  
  
public class ThreadExecutionOrderDemo {  
  
    public static void main(String[] args) throws InterruptedException {  
        // 创建两个 CountDownLatch 实例，分别用于 T1->T2 和 T2->T3 的同步  
        CountDownLatch t1ToT2Latch = new CountDownLatch(1);  
        CountDownLatch t2ToT3Latch = new CountDownLatch(1);  
  
        // T1 线程  
        Thread t1 = new Thread(() -> {  
            System.out.println("T1 开始执行");  
            try {  
                Thread.sleep(1000); // 模拟 T1 执行一些任务  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println("T1 执行完毕");  
            t1ToT2Latch.countDown(); // T1 完成后，计数减一，允许 T2 开始执行  
        });  
  
        // T2 线程  
        Thread t2 = new Thread(() -> {  
            try {  
                t1ToT2Latch.await(); // 等待 T1 完成  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println("T2 开始执行");  
            try {  
                Thread.sleep(1000); // 模拟 T2 执行一些任务  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println("T2 执行完毕");  
            t2ToT3Latch.countDown(); // T2 完成后，计数减一，允许 T3 开始执行  
        });  
  
        // T3 线程  
        Thread t3 = new Thread(() -> {  
            try {  
                t2ToT3Latch.await(); // 等待 T2 完成  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println("T3 开始执行");  
            try {  
                Thread.sleep(1000); // 模拟 T3 执行一些任务  
            } catch (InterruptedException e) {  
                e.printStackTrace();  
            }  
            System.out.println("T3 执行完毕");  
        });  
  
        // 启动线程  
        t1.start();  
        t2.start();  
        t3.start();  
  
        // 等待所有线程执行完毕  
        t1.join();  
        t2.join();  
        t3.join();  
  
        System.out.println("所有线程执行完成");  
    }  
}
```

在这个示例中，`t1ToT2Latch`和`t2ToT3Latch`是两个`CountDownLatch`实例，分别用于控制T1到T2和T2到T3的执行顺序。T2线程在开始执行其主要任务之前会等待`t1ToT2Latch`计数到0，而T3线程则会等待`t2ToT3Latch`计数到0。这样，我们就可以确保T2在T1完成后执行，T3在T2完成后执行。



## 模仿购票系统，目前有500张票，同时有1～4 4个购票窗口，模拟购票流程，打印购票结果，比如：从1窗口购买1张票，剩余499张票

以下是一个简单的Java示例，模仿了一个购票系统。这个系统有500张票，并且有4个购票窗口。每个窗口可以购买票，每次购票后，系统会更新剩余票数并打印出来。

```Java
public class TicketSystemDemo {  
  
    // 总共的票数  
    private static final int TOTAL_TICKETS = 500;  
    // 剩余票数  
    private static int remainingTickets = TOTAL_TICKETS;  
    // 锁对象，用于同步  
    private static final Object lock = new Object();  
  
    public static void main(String[] args) {  
        // 创建并启动4个购票窗口的线程  
        for (int i = 1; i <= 4; i++) {  
            new Thread(new TicketWindow(i)).start();  
        }  
    }  
  
    static class TicketWindow implements Runnable {  
        private int windowNumber;  
  
        public TicketWindow(int windowNumber) {  
            this.windowNumber = windowNumber;  
        }  
  
        @Override  
        public void run() {  
            while (true) {  
                synchronized (lock) { // 使用synchronized块来保证同步  
                    if (remainingTickets > 0) {  
                        buyTicket();  
                    } else {  
                        System.out.println("票已售完，窗口" + windowNumber + "关闭。");  
                        break; // 票卖完了，线程结束  
                    }  
                }  
                // 模拟购票后的其他操作，增加窗口随机性，这里用sleep代替
                try {  
                    Thread.sleep((long) (Math.random() * 1000));  
                } catch (InterruptedException e) {  
                    e.printStackTrace();  
                }  
            }  
        }  
  
        private void buyTicket() {  
            remainingTickets--; // 购买一张票，剩余票数减一  
            System.out.println("从窗口" + windowNumber + "购买1张票，剩余" + remainingTickets + "张票。");  
        }  
    }  
}
```

在这个示例中，`TicketSystemDemo` 类包含了一个模拟购票系统的主程序。`TicketWindow` 类实现了 `Runnable`接口，代表一个购票窗口。每个窗口在一个单独的线程中运行，尝试购买票，直到票卖完为止。

关键点是使用 `synchronized` 块来同步对剩余票数的访问，以避免多个线程同时修改票数导致数据不一致。当剩余票数为0时，窗口线程将结束执行。



## 有一批任务Tasks,  现在我需要实现按批次执行，并且批次可以动态指定，例如[1,3,5,7]第一批执行，[11，13，15，17]第二批执行，...， 最后没有指定的任务就最后一起执行掉。批次之间需要按顺序，前一批执行完了才执行下一批

```Java
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public class TaskRunner {

    public static void runTasksInBatches(List<Runnable> tasks, List<List<Integer>> batchs) throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(10); // 假设使用固定大小的线程池

        // 执行第一批任务
        List<Future<Void>> futures = new ArrayList<>();
        Set<Integer> allBatchTaskIndexs = new HashSet<>();
        for (int i = 0; i < batchs.size(); i++) {
            for (int index : batchs.get(i)) {
                Future<Void> future = (Future<Void>) executor.submit(tasks.get(index));
                futures.add(future);
                allBatchTaskIndexs.add(index);
            }
            // 等待一批任务完成
            for (Future<Void> f : futures) {
                f.get(); // 等待每个任务完成
            }
            futures.clear();
            System.out.println("====第"+i+"批指行完成");
        }


        // 执行剩下的任务
        for (int i = 0; i < tasks.size(); i++) {
            if (!allBatchTaskIndexs.contains(i) ) {
                executor.submit(tasks.get(i));
            }
        }

        // 关闭线程池并等待所有任务完成
        executor.shutdown();
        while (!executor.isTerminated()) {
            // 什么也不做，只是等待
        }
    }

    public static void main(String[] args) {
        // 假设已经创建了100个任务
        List<Runnable> tasks = createTasks(); // 你需要实现这个方法来生成100个任务

        // 第一批和第二批要执行的任务索引
        List<Integer> batch1 = new ArrayList<>(Arrays.asList(1,3,5,7));
        List<Integer> batch2 = new ArrayList<>(Arrays.asList(11,13,15,17));

        List<List<Integer>> batchs = new ArrayList<>();
        batchs.add(batch1);
        batchs.add(batch2);

        try {
            runTasksInBatches(tasks, batchs);
            System.out.println("所有任务执行完毕");
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private static List<Runnable> createTasks() {
        List<Runnable> tasks = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            final int taskId = i;
            tasks.add(() -> System.out.println("执行任务 #" + taskId));
        }
        return tasks;
    }
}
```

在这个示例中，使用了线程池来完成任务的批量执行，然后使用Future来实现任务的批次等待。





## 手撕：生产者-消费者模式（考虑线程安全）

生产者消费者模式，其实很简单。无非就是生产者不停的生产数据，消费者不停的消费数据。

- **这种设计模式需要满足以下三点要求：**

  1. 生产者生产数据到缓冲区中，消费者从缓冲区中取数据。
  2. 如果缓冲区已经满了，则生产者线程阻塞；
  3. 如果缓冲区为空，那么消费者线程阻塞。
- **编写之前分析：**

  1. 定义一个缓存队列，选择一个集合当做缓存，给予缓存上限，缓存队列只有两种行为（生产数据和消费数据）；
  2. 定义一个生产者线程，调用缓存队列中的生产行为；
  3. 定义一个消费者线程，调用缓存队列中的消费行为；
- **生产者-消费者模实现方式:**

通常情况下，有三种方式来实现

1. synchronized + wait() + notify() 方式
2. 可重入锁ReentrantLock （配合多Condition）
3. BlockingQueue 阻塞队列方式：一般面试官不允许你用阻塞队列实现，

### synchronized + wait() + notify() 方式：

代码说明：

1. 缓冲区和计数：使用数组 `buffer` 来作为缓冲区，并通过 `count` 来跟踪当前缓冲区的元素数量。
2. 生产者类：

   - 生产者在无限循环中尝试生产数据。
   - 当缓冲区满时，使用 `wait()` 方法使生产者线程阻塞。
   - 如果有空位，就在缓冲区中生产数据并更新计数，在生产后调用 `notify()` 来唤醒可能在等待的数据消费者。
3. 消费者类：

   - 消费者在无限循环中尝试消费数据。
   - 当缓冲区为空时，使用 `wait()` 方法使消费者线程阻塞。
   - 如果有数据可以消费，就从缓冲区中取出数据并更新计数，在消费后调用 `notify()` 来唤醒可能在等待的生产者。

```Java
class ProducerConsumerWithSync {
    // 缓冲区大小
    private static final int BUFFER_SIZE = 10;
    // 当前缓冲区的元素数量
    private static int count = 0;
    // 缓冲区数组
    private static Object[] buffer = new Object[BUFFER_SIZE];
    // 下一个要放入缓冲区的索引位置
    private static int in = 0;
    // 下一个要取出缓冲区的索引位置
    private static int out = 0;
    // 用于同步的锁对象
    private static final Object lock = new Object();

    // 生产者线程类
    static class Producer extends Thread {
        public void run() {
            // for循环可改为 while(true)
            for (int num = 0; num < 100; num++) {
                synchronized (lock) {
                    // 如果缓冲区满了，生产者线程等待
                    while (count == BUFFER_SIZE) {
                        try {
                            System.out.println("队列已满-生产者等待####################");
                            lock.wait(); // 生产者线程等待
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt(); // 恢复中断状态
                        }
                    }
                    // 生产数据并放入缓冲区
                    buffer[in] = num;
                    in = (in + 1) % BUFFER_SIZE; // 更新下一个放入位置的索引
                    count++; // 更新缓冲区元素数量
                    System.out.println("生产数据-"+num+"｜缓冲区元素数量-"+ count); // 输出生产信息
                    lock.notify(); // 唤醒等待的消费者线程
                }
            }
        }
    }

    // 消费者线程类
    static class Consumer extends Thread {
        public void run() {
            while (true) {
                synchronized (lock) {
                    // 如果缓冲区为空，消费者线程等待
                    while (count == 0) {
                        try {
                            System.out.println("队列为空-消费者等待=====================");
                            lock.wait(); // 消费者线程等待
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt(); // 恢复中断状态
                        }
                    }
                    // 从缓冲区取出数据
                    Object data = buffer[out];
                    out = (out + 1) % BUFFER_SIZE; // 更新下一个取出位置的索引
                    count--; // 更新缓冲区元素数量
                    System.out.println("消费数据-"+data+"｜缓冲区元素数量-"+ count); // 输出消费信息
                    lock.notify(); // 唤醒等待的生产者线程
                }
            }
        }
    }

    // 主方法启动生产者和消费者线程
    public static void main(String[] args) {
        Producer producer = new Producer();
        Consumer consumer = new Consumer();
        producer.start(); // 启动生产者线程
        consumer.start(); // 启动消费者线程
    }
}
```

### 可重入锁ReentrantLock （配合多Condition）

代码说明：

1. ReentrantLock和Condition：

   - 使用 `ReentrantLock` 代替 `synchronized` 关键字来实现锁机制。
   - 引入两个 `Condition`：`notFull` 用于生产者等待缓冲区不满时，`notEmpty` 用于消费者等待缓冲区不为空时。
2. 生产者和消费者逻辑：

   - 生产者在缓冲区满时调用 `notFull.await()`，消费者在缓冲区空时调用 `notEmpty.await()`。
   - 生产或消费后，分别调用 `notEmpty.signal()` 和 `notFull.signal()` 唤醒相应的线程。

```Java
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;

class ProducerConsumerWithReentrantLock {
    // 缓冲区大小
    private static final int BUFFER_SIZE = 10;
    // 当前缓冲区的元素数量
    private static int count = 0;
    // 缓冲区数组
    private static Object[] buffer = new Object[BUFFER_SIZE];
    // 下一个要放入缓冲区的索引位置
    private static int in = 0;
    // 下一个要取出缓冲区的索引位置
    private static int out = 0;
    private static final ReentrantLock lock = new ReentrantLock();
    //用于生产者等待缓冲区不满时
    private static final Condition notFull = lock.newCondition();
    //用于消费者等待缓冲区不为空时
    private static final Condition notEmpty = lock.newCondition();

    // 生产者线程类
    static class Producer extends Thread {
        public void run() {
            // for循环可改为 while(true)
            for (int num = 0; num < 100; num++)  {
                lock.lock();
                try {
                    while (count == BUFFER_SIZE) {
                        System.out.println("队列已满-生产者等待####################");
                        notFull.await(); // 等待缓冲区不满
                    }
                    // 生产数据
                    buffer[in] = num;
                    in = (in + 1) % BUFFER_SIZE;
                    count++;
                    System.out.println("生产数据-"+num+"｜缓冲区元素数量-"+ count); // 输出生产信息
                    notEmpty.signal(); // 唤醒消费者
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } finally {
                    lock.unlock();
                }
            }
        }
    }

    // 消费者线程类
    static class Consumer extends Thread {
        public void run() {
            while (true) {
                lock.lock();
                try {
                    while (count == 0) {
                        System.out.println("队列为空-消费者等待=====================");
                        notEmpty.await(); // 等待缓冲区不为空
                    }
                    // 消费数据
                    Object data = buffer[out];
                    out = (out + 1) % BUFFER_SIZE;
                    count--;
                    System.out.println("消费数据-"+data+"｜缓冲区元素数量-"+ count); // 输出消费信息
                    notFull.signal(); // 唤醒生产者
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } finally {
                    lock.unlock();
                }
            }
        }
    }

    // 主方法启动生产者和消费者线程
    public static void main(String[] args) {
        Producer producer = new Producer();
        Consumer consumer = new Consumer();
        producer.start(); // 启动生产者线程
        consumer.start(); // 启动消费者线程
    }
}
```



## Java实现单例模式（懒汉式、饿汉式、双重检验锁、静态内部类方式、枚举方式）

### 懒汉式单例：

```Java
public class Singleton1 {

    // volatile 关键字修饰变量，防止指令重排序。
    private static volatile Singleton1 instance = null;

    private Singleton1() {
    }

    /**
     * 1、适用于单线程环境（不推荐）
     */
    public static Singleton1 getInstanceA() {
        if (null == instance) {
            instance = new Singleton1();
        }
        return instance;
    }

    /**
     * 2、适用于多线程环境，但效率不高（不推荐）
     */
    public static synchronized Singleton1 getInstanceB() {
        if (instance == null) {
            instance = new Singleton1();
        }
        return instance;
    }

    /**
     * 3、双重检查加锁（推荐）
     */
    public static Singleton1 getInstanceC() {
        // 先判断实例是否存在，若不存在再对类对象进行加锁处理
        if (instance == null) {
            synchronized (Singleton1.class) {
                if (instance == null) {
                    instance = new Singleton1();
                }
            }
        }
        return instance;
    }
}

```

1. **适用于单线程环境（不推荐）**

此方式在单线程的时候工作正常，但在多线程的情况下就有问题了。如果两个线程同时运行到判断instance是否为null的if语句，并且instance的确没有被创建时，那么两个线程都会创建一个实例，此时类型Singleton1就不再满足单例模式的要求了。

```Java
public static Singleton1 getInstanceA() {
    if (null == instance) {
        instance = new Singleton1();
    }
    return instance;
}
```

1. **适用于多线程环境，但效率不高（不推荐）**

为了保证在多线程环境下我们还是只能得到该类的一个实例，只需要在getInstanceB()方法加上同步关键字sychronized，就可以了。**但**每次调用getInstanceB()方法时都被synchronized关键字锁住了，会引起线程阻塞，影响程序的性能。

```Java
public static synchronized Singleton1 getInstanceB() {
    if (instance == null) {
        instance = new Singleton1();
    }
    return instance;
}
```

1. **双重检验锁（推荐）**

为了在多线程环境下，不影响程序的性能，不让线程每次调用getInstanceC()方法时都加锁，而只是在实例未被创建时再加锁，在加锁处理里面还需要判断一次实例是否已存在。

```Java
    public static Singleton1 getInstanceC() {
        // 先判断实例是否存在，若不存在再对类对象进行加锁处理
        if (instance == null) {
            synchronized (Singleton1.class) {
                if (instance == null) {
                    instance = new Singleton1();
                }
            }
        }
        return instance;
    }
```

> **注意 ⚠️： 正确的双重检查锁定模式也需要使用 volatile 才能保证线程安全。**
> 
> ![图片展示了懒汉式单例模式中volatile关键字修饰变量的代码示例。代码为“private static volatile Singleton1 instance = null;”，其中“volatile”关键字被红色框突出显示。该图片与上下文紧密相关，上下文在介绍懒汉式单例模式时提到，JVM在优化代码过程中可能对创建对象的步骤进行重排序，若重排序后变为①③②，会导致实例未初始化便被返回，引发问题。此图片通过代码示例，直观呈现了volatile关键字在防止指令重排序、确保变量可见性方面的作用，是理解懒汉式单例模式中volatile使用的关键内容。](https://cdn.example.com/blog/M2abbxOtSomH8GxUMHTcjXCMnxe.png
> 
> **原因：**  
>   
> 在多处理器的共享内存、或者编译器的优化下, DCL模式并不一定线程 —— **可能 (注意: 只是可能出现) 会发生指令的重排序, 出现半个对象的问题**.
> 
> (1) JVM在创建实例的时候, 是分为如下步骤创建的:
> 
> ① 在堆内存中, 为新的实例开辟空间;  
> ② 初始化构造器, 对实例中的成员进行初始化;  
> ③ 把这个实例的引用 (也就是这里的instance) 指向①中空间的起始地址.
> 
> ==> 也就是说, **Java中创建一个对象的过程并不是原子性操作**.
> 
> (2) 上述过程不是原子性的, 所以就可能出现:
> 
> JVM在优化代码的过程中, 可能对①-③这三个过程进行重排序 —— 因为 JVM会对字节码进行优化, 其中就包括了指令的重排序.
> 
> 如果重排序后变为①③②, 就会出现一些难以捕捉的问题.
> 
>   
> 例如：由于先执行了 ①③，就有可能直接执行到return instance;  那此时外部拿到的instance就是一个还没执行②的instance，也就是一个没有经过初始化的instance，使用起来数据这些是错的，会有问题。  
>   
> 所以我们才必须在定义变量的时候加上 volatile，他能避免上面的重排序，确保按照①②③顺序执行，最终返回的instance就没问题了

1. **静态内部类方式（推荐）**

加载一个类时，其内部类不会同时被加载。一个类被加载，当且仅当其某个静态成员（静态域、构造器、静态方法等）被调用时发生。 由于在调用 StaticSingleton.getInstance() 的时候，才会对单例进行初始化，而且通过反射，是不能从外部类获取内部类的属性的；由于静态内部类的特性，只有在其被第一次引用的时候才会被加载，所以可以保证其线程安全性。

总结：

优势：兼顾了懒汉模式的内存优化（使用时才初始化）以及饿汉模式的安全性。

劣势：需要两个类去做到这一点，虽然不会创建静态内部类的对象，但是其 Class 对象还是会被创建，而且是属于永久带的对象。

```Java
public class StaticSingleton {
    /**
     * 私有构造方法，禁止在其他类中创建实例
     */
    private StaticSingleton() {
    }

    /**
     * 获取实例
     */
    public static StaticSingleton getInstance() {
        return StaticSingletonHolder.instance;
    }

    /**
     * 一个私有的静态内部类，用于初始化一个静态final实例
     */
    private static class StaticSingletonHolder {
        private static final StaticSingleton instance = new StaticSingleton();
    }

    /**
     * 方法A
     */
    public void methodA() {
    }

    /**
     * 方法B
     */
    public void methodB() {
    }

    public static void main(String[] args) {
        StaticSingleton.getInstance().methodA();
        StaticSingleton.getInstance().methodB();
    }
}
```

### **饿汉式单例**

1. **饿汉式（推荐）**

饿汉式单例类:在类初始化时，已经自行实例化。

```Java
public class Singleton2 {

    private static final Singleton2 instance = new Singleton2();

    private Singleton2() {
    }

    public static Singleton2 getInstance() {
        return instance;
    }
}
```

1. **枚举方式（推荐）**

创建枚举默认就是线程安全的，所以不需要担心double checked locking，而且还能防止反序列化导致重新创建新的对象。保证只有一个实例（即使使用反射机制也无法多次实例化一个枚举量）。

```Java
public class Singleton {
    public static void main(String[] args) {
        Single single = Single.SINGLE;
        single.print();
    }

    enum Single {
        SINGLE;

        private Single() {
        }

        public void print() {
            System.out.println("hello world");
        }
    }
}
```