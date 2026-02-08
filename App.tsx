
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { db, Item } from './db/database';
import Layout from './components/Layout';
import ItemList from './components/ItemList';
import Breadcrumbs, { PathStep } from './components/Breadcrumbs';
import AddItemModal from './components/AddItemModal';
import SearchBar from './components/SearchBar';
import ShakeResultModal from './components/ShakeResultModal';
import SettingsModal from './components/SettingsModal';

const App: React.FC = () => {
  const [isReady, setIsReady] = useState<boolean>(false);
  const [path, setPath] = useState<PathStep[]>([{ id: null, name: '家' }]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [isCounting, setIsCounting] = useState(false);
  const statsTimerRef = useRef<number | null>(null);
  
  // Shake related state
  const [shakeResult, setShakeResult] = useState<{ item: Item, pathSteps: PathStep[], fullPathName: string } | null>(null);
  const lastShakeTime = useRef<number>(0);

  const currentParentId = path[path.length - 1].id;

  const initDB = useCallback(async () => {
    try {
      if (!db.isOpen()) {
        await db.open();
      }
      
      const count = await db.items.count();
      if (count === 0) {
        // 初始化基础物品（如房间）
        const livingRoomId = await db.items.add({ name: '客厅', parent_id: null, icon: '🛋️', quantity: 1, updated_at: Date.now() });
        const bedroomId = await db.items.add({ name: '卧室', parent_id: null, icon: '🛏️', quantity: 1, updated_at: Date.now() });
        
        await db.items.bulkAdd([
          { name: '沙发', parent_id: livingRoomId as number, icon: '🛋️', quantity: 2, updated_at: Date.now() },
          { name: '大衣柜', parent_id: bedroomId as number, icon: '👚', quantity: 1, updated_at: Date.now() },
        ]);
      }
      
      setIsReady(true);
    } catch (error) {
      console.error("Failed to open database:", error);
    }
  }, []);

  useEffect(() => {
    initDB();
  }, [initDB]);

  const handlePickRandomItem = useCallback(async () => {
    const allItems = await db.items.toArray();
    if (allItems.length === 0) return;

    const randomItem = allItems[Math.floor(Math.random() * allItems.length)];
    
    // Resolve path for the picked item
    const steps: PathStep[] = [{ id: null, name: '家' }];
    const ancestors: string[] = [];
    let currentParentId = randomItem.parent_id;
    const tempSteps: PathStep[] = [];

    while (currentParentId !== null) {
      const parent = allItems.find(i => i.id === currentParentId);
      if (parent) {
        tempSteps.unshift({ id: parent.id!, name: parent.name });
        ancestors.push(parent.name);
        currentParentId = parent.parent_id;
      } else {
        break;
      }
    }

    const fullPathSteps = [...steps, ...tempSteps];
    const fullPathName = ancestors.length > 0 ? ancestors.join(' ← ') : '顶级位置';

    setShakeResult({
      item: randomItem,
      pathSteps: fullPathSteps,
      fullPathName
    });

    if (window.navigator && window.navigator.vibrate) {
      window.navigator.vibrate([20, 10, 20]);
    }
  }, []);

  useEffect(() => {
    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity;
      if (!acc) return;

      const threshold = 18;
      const curTime = Date.now();
      
      const acceleration = Math.sqrt(
        (acc.x || 0) ** 2 + 
        (acc.y || 0) ** 2 + 
        (acc.z || 0) ** 2
      );

      if (acceleration > threshold) {
        if (curTime - lastShakeTime.current > 2000) {
          lastShakeTime.current = curTime;
          handlePickRandomItem();
        }
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [handlePickRandomItem]);

  const handleNavigate = (item: Item) => {
    if (item.id !== undefined) {
      setPath(prev => [...prev, { id: item.id!, name: item.name }]);
    }
  };

  const handleJump = (index: number) => {
    setPath(prev => prev.slice(0, index + 1));
    setTotalCount(null);
  };

  const handleSearchNavigate = (newPath: PathStep[]) => {
    setPath(newPath);
    setTotalCount(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const calculateTotalItems = async () => {
    if (isCounting) return;
    setIsCounting(true);
    
    if (statsTimerRef.current) {
      window.clearTimeout(statsTimerRef.current);
    }

    try {
      const allItems = await db.items.toArray();
      
      const countRecursive = (parentId: number | null): number => {
        const children = allItems.filter(item => item.parent_id === parentId);
        let sum = 0;
        children.forEach(child => {
          // 累加物品自身数量及其内部嵌套物品的数量
          sum += (child.quantity || 0);
          if (child.id !== undefined) {
            sum += countRecursive(child.id);
          }
        });
        return sum;
      };

      const result = countRecursive(currentParentId);
      setTotalCount(result);
      
      // 显示 5 秒后消失
      statsTimerRef.current = window.setTimeout(() => {
        setTotalCount(null);
        statsTimerRef.current = null;
      }, 5000);
    } catch (e) {
      console.error("Stats calculation failed", e);
    } finally {
      setIsCounting(false);
    }
  };

  const handleDataRefresh = () => {
    setPath([{ id: null, name: '家' }]);
    setTotalCount(null);
  };

  return (
    <Layout>
      <div className="flex flex-col items-start gap-6 w-full animate-in fade-in duration-500">
        <header className="flex flex-col gap-5 w-full">
          <div className="flex items-center justify-between">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">
              家庭物品管理
            </h1>
            <div className={`w-2 h-2 rounded-full ${isReady ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : 'bg-amber-500 animate-pulse'}`} title={isReady ? '在线' : '初始化中'}></div>
          </div>
          
          <div className="space-y-3">
            <SearchBar onSearchResultClick={handleSearchNavigate} />
            <Breadcrumbs path={path} onJump={handleJump} />
          </div>
        </header>

        {isReady && (
          <div className="w-full pb-32">
            <ItemList 
              parentId={currentParentId} 
              onNavigate={handleNavigate} 
            />
          </div>
        )}

        {/* 统计提示框 - 调整至 bottom-28，明显高于加号按钮 */}
        {totalCount !== null && (
          <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="bg-[#37352f] text-white px-5 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/5">
              <span className="text-[10px] font-bold opacity-50 uppercase tracking-[0.2em]">统计数据</span>
              <span className="text-sm font-semibold tracking-tight">{totalCount} 件物品</span>
            </div>
          </div>
        )}

        {/* 底部控制组 */}
        <div className="fixed bottom-8 left-8 flex items-center gap-3 z-40">
          <button
            onClick={calculateTotalItems}
            disabled={isCounting}
            className="w-12 h-12 bg-white border border-gray-100 text-gray-400 rounded-full flex items-center justify-center shadow-lg hover:text-gray-900 hover:border-gray-200 active:scale-95 transition-all"
            aria-label="统计总数"
          >
            {isCounting ? (
              <div className="w-4 h-4 border-2 border-gray-200 border-t-gray-900 rounded-full animate-spin"></div>
            ) : (
              <span className="text-lg font-bold">#</span>
            )}
          </button>

          <button
            onClick={() => setIsSettingsOpen(true)}
            className="w-12 h-12 bg-white border border-gray-100 text-gray-400 rounded-full flex items-center justify-center shadow-lg hover:text-gray-900 hover:border-gray-200 active:scale-95 transition-all"
            aria-label="设置"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>

        {/* 悬浮添加按钮 (右下角) */}
        <button
          onClick={() => setIsModalOpen(true)}
          className="fixed bottom-8 right-8 w-14 h-14 bg-gray-900 text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-110 active:scale-95 transition-all group z-40"
          aria-label="添加物品"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 group-hover:rotate-90 transition-transform duration-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>

        <AddItemModal 
          isOpen={isModalOpen} 
          onClose={() => setIsModalOpen(false)} 
          parentId={currentParentId} 
        />

        <SettingsModal 
          isOpen={isSettingsOpen} 
          onClose={() => setIsSettingsOpen(false)} 
          onDataChange={handleDataRefresh}
        />

        {shakeResult && (
          <ShakeResultModal
            item={shakeResult.item}
            pathSteps={shakeResult.pathSteps}
            fullPathName={shakeResult.fullPathName}
            onClose={() => setShakeResult(null)}
            onGoTo={(newPath) => {
              handleSearchNavigate(newPath);
              setShakeResult(null);
            }}
          />
        )}
      </div>
    </Layout>
  );
};

export default App;
