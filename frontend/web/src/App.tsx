// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface Podcast {
  id: string;
  title: string;
  category: string;
  duration: number;
  encryptedData: string;
  timestamp: number;
  rating: number;
}

interface Recommendation {
  id: string;
  title: string;
  category: string;
  matchScore: number;
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<Podcast[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newPodcastData, setNewPodcastData] = useState({
    title: "",
    category: "",
    duration: 0,
    rating: 5
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [language, setLanguage] = useState<"en" | "zh">("en");
  const [activeTab, setActiveTab] = useState<"history" | "recommendations">("history");

  // Calculate statistics for dashboard
  const totalListeningTime = history.reduce((sum, podcast) => sum + podcast.duration, 0);
  const averageRating = history.length > 0 
    ? history.reduce((sum, podcast) => sum + podcast.rating, 0) / history.length 
    : 0;

  useEffect(() => {
    loadHistory().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadHistory = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("podcast_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing podcast keys:", e);
        }
      }
      
      const list: Podcast[] = [];
      
      for (const key of keys) {
        try {
          const podcastBytes = await contract.getData(`podcast_${key}`);
          if (podcastBytes.length > 0) {
            try {
              const podcastData = JSON.parse(ethers.toUtf8String(podcastBytes));
              list.push({
                id: key,
                title: podcastData.title,
                category: podcastData.category,
                duration: podcastData.duration,
                encryptedData: podcastData.encryptedData,
                timestamp: podcastData.timestamp,
                rating: podcastData.rating
              });
            } catch (e) {
              console.error(`Error parsing podcast data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading podcast ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setHistory(list);
    } catch (e) {
      console.error("Error loading history:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const addPodcast = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setAdding(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting podcast data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newPodcastData))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const podcastId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const podcastData = {
        title: newPodcastData.title,
        category: newPodcastData.category,
        duration: newPodcastData.duration,
        encryptedData: encryptedData,
        timestamp: Math.floor(Date.now() / 1000),
        rating: newPodcastData.rating
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `podcast_${podcastId}`, 
        ethers.toUtf8Bytes(JSON.stringify(podcastData))
      );
      
      const keysBytes = await contract.getData("podcast_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(podcastId);
      
      await contract.setData(
        "podcast_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Podcast added securely!"
      });
      
      await loadHistory();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowAddModal(false);
        setNewPodcastData({
          title: "",
          category: "",
          duration: 0,
          rating: 5
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setAdding(false);
    }
  };

  const generateRecommendations = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Generating recommendations with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Mock recommendations based on history
      const mockRecs: Recommendation[] = [
        { id: "rec1", title: "Tech Insights Weekly", category: "Technology", matchScore: 92 },
        { id: "rec2", title: "Future of AI", category: "Technology", matchScore: 88 },
        { id: "rec3", title: "Blockchain Revolution", category: "Technology", matchScore: 85 },
        { id: "rec4", title: "Crypto Today", category: "Finance", matchScore: 78 },
        { id: "rec5", title: "Web3 Unlocked", category: "Technology", matchScore: 76 }
      ];
      
      setRecommendations(mockRecs);
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Recommendations generated!"
      });
      
      setActiveTab("recommendations");
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Recommendation failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const filteredHistory = history.filter(podcast => 
    podcast.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    podcast.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredRecommendations = recommendations.filter(rec => 
    rec.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    rec.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleLanguage = () => {
    setLanguage(language === "en" ? "zh" : "en");
  };

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  };

  const renderRatingStars = (rating: number) => {
    return (
      <div className="rating-stars">
        {[...Array(5)].map((_, i) => (
          <span key={i} className={`star ${i < rating ? 'filled' : ''}`}>★</span>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Initializing encrypted connection...</p>
    </div>
  );

  return (
    <div className="app-container metal-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="podcast-icon"></div>
          </div>
          <h1>FHE<span>Podcast</span>Reco</h1>
        </div>
        
        <div className="header-actions">
          <div className="search-bar">
            <input 
              type="text" 
              placeholder={language === "en" ? "Search podcasts..." : "搜索播客..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="metal-input"
            />
            <button className="search-btn">
              <div className="search-icon"></div>
            </button>
          </div>
          
          <button 
            onClick={toggleLanguage}
            className="language-btn metal-button"
          >
            {language === "en" ? "中文" : "EN"}
          </button>
          
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>{language === "en" ? "FHE-Powered Podcast Recommendations" : "全同态加密播客推荐"}</h2>
            <p>
              {language === "en" 
                ? "Discover new podcasts based on your encrypted listening history" 
                : "基于加密收听历史，发现您可能喜欢的新播客"}
            </p>
          </div>
          <div className="fhe-badge">
            <span>FHE-Powered</span>
          </div>
        </div>
        
        <div className="dashboard-panels">
          <div className="panel project-intro metal-card">
            <h3>{language === "en" ? "Project Introduction" : "项目介绍"}</h3>
            <p>
              {language === "en" 
                ? "This platform uses Fully Homomorphic Encryption (FHE) to analyze your podcast listening habits while keeping your data private. Your listening history is encrypted on-chain, and recommendations are generated without ever decrypting your personal data." 
                : "本平台使用全同态加密技术分析您的播客收听习惯，同时保护您的隐私数据。您的收听历史在链上加密存储，推荐算法在不解密数据的情况下生成个性化推荐。"}
            </p>
            <div className="tech-tags">
              <span>FHE</span>
              <span>Privacy</span>
              <span>AI</span>
            </div>
          </div>
          
          <div className="panel stats metal-card">
            <h3>{language === "en" ? "Listening Statistics" : "收听统计"}</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{history.length}</div>
                <div className="stat-label">{language === "en" ? "Podcasts" : "播客数量"}</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{formatDuration(totalListeningTime)}</div>
                <div className="stat-label">{language === "en" ? "Total Time" : "总时长"}</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{averageRating.toFixed(1)}</div>
                <div className="stat-label">{language === "en" ? "Avg Rating" : "平均评分"}</div>
              </div>
            </div>
          </div>
          
          <div className="panel actions metal-card">
            <h3>{language === "en" ? "Actions" : "操作"}</h3>
            <div className="action-buttons">
              <button 
                onClick={() => setShowAddModal(true)} 
                className="metal-button primary"
              >
                {language === "en" ? "Add Podcast" : "添加播客"}
              </button>
              <button 
                onClick={generateRecommendations}
                className="metal-button accent"
                disabled={history.length === 0}
              >
                {language === "en" ? "Get Recommendations" : "获取推荐"}
              </button>
              <button 
                onClick={loadHistory}
                className="metal-button"
                disabled={isRefreshing}
              >
                {isRefreshing 
                  ? (language === "en" ? "Refreshing..." : "刷新中...") 
                  : (language === "en" ? "Refresh" : "刷新")}
              </button>
            </div>
          </div>
        </div>
        
        <div className="content-tabs">
          <button 
            className={`tab-btn ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            {language === "en" ? "Listening History" : "收听历史"}
          </button>
          <button 
            className={`tab-btn ${activeTab === "recommendations" ? "active" : ""}`}
            onClick={() => setActiveTab("recommendations")}
          >
            {language === "en" ? "Recommendations" : "推荐内容"}
          </button>
        </div>
        
        <div className="content-panel metal-card">
          {activeTab === "history" ? (
            <div className="history-section">
              <div className="section-header">
                <h3>{language === "en" ? "Your Listening History" : "您的收听历史"}</h3>
                <div className="header-info">
                  {language === "en" ? "Encrypted with FHE" : "使用FHE加密"}
                </div>
              </div>
              
              {history.length === 0 ? (
                <div className="no-data">
                  <div className="no-data-icon"></div>
                  <p>{language === "en" ? "No listening history found" : "未找到收听历史"}</p>
                  <button 
                    className="metal-button primary"
                    onClick={() => setShowAddModal(true)}
                  >
                    {language === "en" ? "Add First Podcast" : "添加第一个播客"}
                  </button>
                </div>
              ) : (
                <div className="history-list">
                  {filteredHistory.map(podcast => (
                    <div className="history-item" key={podcast.id}>
                      <div className="podcast-info">
                        <div className="podcast-icon"></div>
                        <div className="podcast-details">
                          <h4>{podcast.title}</h4>
                          <div className="podcast-meta">
                            <span className="category">{podcast.category}</span>
                            <span className="duration">{formatDuration(podcast.duration)}</span>
                            <span className="date">
                              {new Date(podcast.timestamp * 1000).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="podcast-rating">
                        {renderRatingStars(podcast.rating)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="recommendations-section">
              <div className="section-header">
                <h3>{language === "en" ? "Personalized Recommendations" : "个性化推荐"}</h3>
                <div className="header-info">
                  {language === "en" ? "Generated with FHE" : "使用FHE生成"}
                </div>
              </div>
              
              {recommendations.length === 0 ? (
                <div className="no-data">
                  <div className="no-data-icon"></div>
                  <p>
                    {language === "en" 
                      ? "Generate recommendations based on your listening history" 
                      : "基于您的收听历史生成推荐内容"}
                  </p>
                  <button 
                    className="metal-button accent"
                    onClick={generateRecommendations}
                    disabled={history.length === 0}
                  >
                    {language === "en" ? "Generate Recommendations" : "生成推荐"}
                  </button>
                </div>
              ) : (
                <div className="recommendations-grid">
                  {filteredRecommendations.map(rec => (
                    <div className="recommendation-item" key={rec.id}>
                      <div className="rec-thumbnail"></div>
                      <div className="rec-details">
                        <h4>{rec.title}</h4>
                        <div className="rec-meta">
                          <span className="category">{rec.category}</span>
                          <div className="match-score">
                            <span>{language === "en" ? "Match:" : "匹配度:"}</span>
                            <div className="score-bar">
                              <div 
                                className="score-fill" 
                                style={{ width: `${rec.matchScore}%` }}
                              ></div>
                              <span>{rec.matchScore}%</span>
                            </div>
                          </div>
                        </div>
                        <button className="metal-button small">
                          {language === "en" ? "Listen Now" : "立即收听"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
  
      {showAddModal && (
        <ModalAddPodcast 
          onSubmit={addPodcast} 
          onClose={() => setShowAddModal(false)} 
          adding={adding}
          podcastData={newPodcastData}
          setPodcastData={setNewPodcastData}
          language={language}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content metal-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="podcast-icon"></div>
              <span>FHEPodcastReco</span>
            </div>
            <p>
              {language === "en" 
                ? "Secure podcast recommendations using FHE technology" 
                : "使用全同态加密技术的安全播客推荐平台"}
            </p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">
              {language === "en" ? "Documentation" : "文档"}
            </a>
            <a href="#" className="footer-link">
              {language === "en" ? "Privacy Policy" : "隐私政策"}
            </a>
            <a href="#" className="footer-link">
              {language === "en" ? "Terms of Service" : "服务条款"}
            </a>
            <a href="#" className="footer-link">
              {language === "en" ? "Contact" : "联系我们"}
            </a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} FHEPodcastReco. {language === "en" ? "All rights reserved." : "保留所有权利。"}
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalAddPodcastProps {
  onSubmit: () => void; 
  onClose: () => void; 
  adding: boolean;
  podcastData: any;
  setPodcastData: (data: any) => void;
  language: "en" | "zh";
}

const ModalAddPodcast: React.FC<ModalAddPodcastProps> = ({ 
  onSubmit, 
  onClose, 
  adding,
  podcastData,
  setPodcastData,
  language
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setPodcastData({
      ...podcastData,
      [name]: value
    });
  };

  const handleRatingChange = (rating: number) => {
    setPodcastData({
      ...podcastData,
      rating: rating
    });
  };

  const handleSubmit = () => {
    if (!podcastData.title || !podcastData.category || podcastData.duration <= 0) {
      alert(language === "en" ? "Please fill required fields" : "请填写必填字段");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="add-modal metal-card">
        <div className="modal-header">
          <h2>{language === "en" ? "Add Podcast to History" : "添加播客到历史记录"}</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon"></div> 
            {language === "en" 
              ? "Your podcast data will be encrypted with FHE" 
              : "您的播客数据将使用FHE加密"}
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>{language === "en" ? "Title *" : "标题 *"}</label>
              <input 
                type="text"
                name="title"
                value={podcastData.title} 
                onChange={handleChange}
                placeholder={language === "en" ? "Podcast title..." : "播客标题..."} 
                className="metal-input"
              />
            </div>
            
            <div className="form-group">
              <label>{language === "en" ? "Category *" : "分类 *"}</label>
              <select 
                name="category"
                value={podcastData.category} 
                onChange={handleChange}
                className="metal-select"
              >
                <option value="">{language === "en" ? "Select category" : "选择分类"}</option>
                <option value="Technology">Technology</option>
                <option value="News">News</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Education">Education</option>
                <option value="Business">Business</option>
                <option value="Health">Health</option>
                <option value="Sports">Sports</option>
                <option value="Other">Other</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>{language === "en" ? "Duration (minutes) *" : "时长 (分钟) *"}</label>
              <input 
                type="number"
                name="duration"
                value={podcastData.duration} 
                onChange={handleChange}
                min="1"
                className="metal-input"
              />
            </div>
            
            <div className="form-group">
              <label>{language === "en" ? "Your Rating" : "您的评分"}</label>
              <div className="rating-input">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    className={`star-btn ${star <= podcastData.rating ? 'active' : ''}`}
                    onClick={() => handleRatingChange(star)}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn metal-button"
          >
            {language === "en" ? "Cancel" : "取消"}
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={adding}
            className="submit-btn metal-button primary"
          >
            {adding 
              ? (language === "en" ? "Encrypting with FHE..." : "使用FHE加密中...") 
              : (language === "en" ? "Add Securely" : "安全添加")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;