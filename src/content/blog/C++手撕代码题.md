---
title: "C++手撕代码题"
description: "参考：手撸一个智能指针https://mp.weixin.qq.com/s/n8O0Xn8hqpa5On-h8Zlcbg C++ class SharedCount { public: SharedCount : count{1} {}…"
pubDate: 2026-12-22
category: "算法与面试"
tags: [面试]
draft: true
---
# C++手撕代码题

<readonly-block type="isv"></readonly-block>

## 手撕智能指针

参考：[手撸一个智能指针](https://mp.weixin.qq.com/s/n8O0Xn8hqpa5On-h8Zlcbg)

```C++
#include <atomic>
#include <iostream>

class SharedCount {
   public:
    SharedCount() : count_{1} {}

    void add() { ++count_; }

    void minus() { --count_; }

    int get() const { return count_; }

   private:
    std::atomic<int> count_;
};

template <typename T>
class SharedPtr {
   public:
    template <typename U>
    friend class SharedPtr;

    template <typename K, typename U>
    friend SharedPtr<K> static_pointer_cast(const SharedPtr<U>& p);

    SharedPtr(T* ptr) : ptr_{ptr}, ref_count_{new SharedCount} {}

    SharedPtr() : ptr_{nullptr}, ref_count_{new SharedCount} {}

    ~SharedPtr() { clean(); }

    SharedPtr(const SharedPtr& p) {
        this->ptr_ = p.ptr_;
        this->ref_count_ = p.ref_count_;
        ref_count_->add();
    }

    SharedPtr(SharedPtr&& p) {
        this->ptr_ = p.ptr_;
        this->ref_count_ = p.ref_count_;
        p.ptr_ = nullptr;
        p.ref_count_ = nullptr;
    }

    SharedPtr& operator=(const SharedPtr& p) {
        if (this == &p) return *this;
        clean();
        this->ptr_ = p.ptr_;
        this->ref_count_ = p.ref_count_;
        ref_count_->add();
        return *this;
    }

    SharedPtr& operator=(SharedPtr&& p) {
        if (this == &p) return *this;
        clean();
        this->ptr_ = p.ptr_;
        this->ref_count_ = p.ref_count_;
        p.ptr_ = nullptr;
        p.ref_count_ = nullptr;
        return *this;
    }

    int use_count() { return ref_count_->get(); }

    T* get() const { return ptr_; }

    T* operator->() const { return ptr_; }

    T& operator*() const { return *ptr_; }

    operator bool() const { return ptr_; }

   private:
    template <typename U>
    SharedPtr(const SharedPtr<U>& p, T* ptr) {
        this->ptr_ = ptr;
        this->ref_count_ = p.ref_count_;
        ref_count_->add();
    }

    void clean() {
        if (ref_count_) {
            ref_count_->minus();
            if (ref_count_->get() == 0) {
                if (ptr_) delete ptr_;
                delete ref_count_;
            }
        }
    }

    T* ptr_;
    SharedCount* ref_count_;
};

template <typename T, typename U>
SharedPtr<T> static_pointer_cast(const SharedPtr<U>& p) {
    T* ptr = static_cast<T*>(p.get());
    return SharedPtr<T>(p, ptr);
}

struct A {
    A() { std::cout << "A() \n"; }
    ~A() { std::cout << "~A() \n"; }
};

struct B : A {
    B() { std::cout << "B() \n"; }
    ~B() { std::cout << "~B() \n"; }
};

//测试
void test_cast_shared() {
    B* a = new B;
    SharedPtr<B> ptr(a);
    {
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<A> b = static_pointer_cast<A>(ptr);
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<B> c = ptr;
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<B> d = ptr;
        std::cout << ptr.use_count() << std::endl;
    }
    std::cout << ptr.use_count() << std::endl;
}

void test_simple_shared() {
    A* a = new A;
    SharedPtr<A> ptr(a);
    {
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<A> b = ptr;
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<A> c = ptr;
        std::cout << ptr.use_count() << std::endl;
        SharedPtr<A> d = std::move(b);
        std::cout << ptr.use_count() << std::endl;
    }
    std::cout << ptr.use_count() << std::endl;
}

int main() { 
    test_simple_shared(); 
}
```

扩充阅读：[C++ 智能指针最佳实践&源码分析](https://mp.weixin.qq.com/s/b_xlJF1-Cplgs-uawWuUow)



## 手撕单例模式

面试的时候，最好写出线程安全的单例模式。最简单，也是最实用的就是利用c++11的静态局部变量来实现线程安全懒汉单例。

```C++
class singleton{
public:
 
    //-只适合c++11以上标准
    static singleton& getInstance(){
        //-静态局部变量实现懒汉模式
        //只有第一次调用getInstance的时候才会初始化instance，且全局只会初始化一次
        static singleton instance;
        return instance;}
    };
    
    
    //-将拷贝构造，移动构造，拷贝运算符，移动运算符删除
    singleton(const singleton&) = delete;
    singleton& operator=(const singleton&) = delete;
    singleton(singleton &&) = delete;
    singleton & operator = (singleton && ) = delete;
    
    //-public析构，当进程结束后，内存销毁静态局部变量时会调用析构
    ~singleton();
    
private:
    singleton();//-将构造函数设为私有，这样用户无法自己创建对象
 }
```

静态局部变量通过静态方法获得，且只有当该静态方法第一次执行的时候才会初始化，且后续再次调用该方法也不会再次初始化，这是静态局部变量的特性。

而在c++11以上标准中，静态局部变量初始化是线程安全的。当其中一个线程初始化instance的时候，会阻塞其它线程的初始化行为。

扩充阅读：[C++ 单例模式总结与剖析 - 行者孙](https://www.cnblogs.com/sunchaothu/p/10389842.html)



## 手撕LRU算法

**代码思路** 利用哈希表和链表，哈希表用来查找元素，链表用来存储元素，链表的最开始一位表示最近未使用的值，最后一位表示最近刚使用的值。

leetcode：[146. LRU 缓存 - 力扣（LeetCode）](https://leetcode.cn/problems/lru-cache/)

**1.unorderer_map + list**

利用C++的STL模板容器 unordered_map(内部实现哈希表，元素排列无序，查询效率高)辅以list(双向链表容器，快速删除元素，支持头插和尾插)来实现。

```C++
//利用已有双向链表 STL list
class LRUCache {
private:
    int capacity;
    list< pair<int,int> >cache;//自带双向链表容器list
    unordered_map<int, list< pair<int,int> >::iterator>map;//键值对，值存迭代器位置
public:
    LRUCache(int capacity):capacity(capacity) {
    }
    
    int get(int key) {
        if(map.find(key)==map.end())
            return -1;
            
        auto key_value = *map[key];
        cache.erase(map[key]);
        cache.push_front(key_value);
        map[key] = cache.begin();
        return key_value.second;
    }

    void put(int key, int value) {
        if(map.find(key)==map.end()){
            if(cache.size()==capacity){
                map.erase(cache.back().first);
                cache.pop_back();
            }
        }else{
            cache.erase(map[key]);
        }
        cache.push_front({key,value});
        map[key]=cache.begin();
    }
};
```

**2.unordered_map + 自定义双向链表**

```C++
//手动实现双向链表
struct DLinkedNode{
    int key,value;
    DLinkedNode* prev;//前向指针
    DLinkedNode* next;//后向指针
    DLinkedNode():key(0),value(0),prev(nullptr),next(nullptr){}//无参构造函数
    DLinkedNode(int _key,int _value):key(_key),value(_value),prev(nullptr),next(nullptr){}//有参构造函数
};
class LRUCache {
private:
    unordered_map<int,DLinkedNode*>cache; //map key映射链表的节点
    // 使用伪头部和伪尾部节点
    DLinkedNode* head;//链表头
    DLinkedNode* tail;//链表尾
    int size;
    int capacity;
public:
    //构造函数
    LRUCache(int capacity):capacity(capacity),size(0) {
        head = new DLinkedNode();
        tail = new DLinkedNode();
        head->next = tail;
        tail->prev = head;
    }
    
    int get(int key) {
        if(!cache.count(key))//不存在返回-1
            return -1;
        DLinkedNode* node = cache[key];
        moveToHead(node);//先删后加（哈希表不动）
        return node->value;
    }
    
    void put(int key, int value) {
        if(!cache.count(key)){//key不存在的话，新增加入链表，并且加入哈希表
            DLinkedNode* node = new DLinkedNode(key,value);
            cache[key] = node;//通过key标志node，放入哈希表
            addToHead(node);//放入链表头
            ++size;
            if(size > capacity){//判断链表实际大小和容器规定大小
                DLinkedNode* removed = removeTail();
                cache.erase(removed->key);//根据key删除node
                delete removed;//释放指针防止泄露
                --size;
            }
        }else{//key已存在的话(需要更新值value)，先删后加入链表头（哈希表不动）
            DLinkedNode* node = cache[key];
            node->value = value;//更新原来的value
            moveToHead(node);   
        }
    }

    void addToHead(DLinkedNode* node){
        node->prev = head;
        node->next = head->next;
        head->next->prev = node;
        head->next = node;
    }
    void removeNode(DLinkedNode* node){
        node->prev->next = node->next;
        node->next->prev = node->prev;
    }
    void moveToHead(DLinkedNode* node){
        removeNode(node);
        addToHead(node);
    }
    DLinkedNode* removeTail(){
        DLinkedNode* node = tail->prev;
        removeNode(node);
        return node;
    }
};
```



如果要实现模板通用型 lru 算法，可以参考：[组件设计系列：实现一个LRU缓存类](https://mp.weixin.qq.com/s/SfZ12SnRkvVu4M2HD9jMSA)