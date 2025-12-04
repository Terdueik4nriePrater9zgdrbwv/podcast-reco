// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PodcastRecommendationFHE is SepoliaConfig {

    // Struct to hold encrypted user listening history and skip behavior
    struct EncryptedPodcastHistory {
        uint256 id;
        euint32 encryptedListenedEpisodes;  // Encrypted listened episodes
        euint32 encryptedSkippedEpisodes;   // Encrypted skipped episodes
        uint256 timestamp;
    }

    // Struct to hold decrypted podcast recommendation details
    struct DecryptedPodcastRecommendation {
        string[] recommendedPodcasts;
        bool isRevealed;
    }

    // Contract state
    uint256 public historyCount;
    mapping(uint256 => EncryptedPodcastHistory) public encryptedHistories;
    mapping(uint256 => DecryptedPodcastRecommendation) public decryptedRecommendations;

    // Encrypted podcast recommendation cache (for optimization)
    mapping(string => euint32) private encryptedPodcastCount;
    string[] private podcastList;

    // Events
    event PodcastHistorySubmitted(uint256 indexed id, uint256 timestamp);
    event RecommendationRequested(uint256 indexed id);
    event RecommendationDecrypted(uint256 indexed id);

    modifier onlyUser(uint256 historyId) {
        // In real implementation, add access control logic
        // For example: require(msg.sender == userOf[historyId], "Not authorized");
        _;
    }

    /// @notice Submit a new encrypted podcast listening and skipping history
    function submitEncryptedPodcastHistory(
        euint32 encryptedListenedEpisodes,
        euint32 encryptedSkippedEpisodes
    ) public {
        historyCount += 1;
        uint256 newId = historyCount;

        encryptedHistories[newId] = EncryptedPodcastHistory({
            id: newId,
            encryptedListenedEpisodes: encryptedListenedEpisodes,
            encryptedSkippedEpisodes: encryptedSkippedEpisodes,
            timestamp: block.timestamp
        });

        // Initialize decrypted state
        decryptedRecommendations[newId] = DecryptedPodcastRecommendation({
            recommendedPodcasts: new string ,
            isRevealed: false
        });

        emit PodcastHistorySubmitted(newId, block.timestamp);
    }

    /// @notice Request personalized podcast recommendation based on encrypted history
    function requestPodcastRecommendation(uint256 historyId) public onlyUser(historyId) {
        EncryptedPodcastHistory storage history = encryptedHistories[historyId];
        require(!decryptedRecommendations[historyId].isRevealed, "Recommendation already revealed");

        // Prepare encrypted data for FHE-based analysis
        bytes32 ;
        ciphertexts[0] = FHE.toBytes32(history.encryptedListenedEpisodes);
        ciphertexts[1] = FHE.toBytes32(history.encryptedSkippedEpisodes);

        // Request recommendation
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptPodcastRecommendation.selector);
        emit RecommendationRequested(historyId);
    }

    /// @notice Callback for decrypted podcast recommendation
    function decryptPodcastRecommendation(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 historyId = requestId;  // Use request ID as a reference
        EncryptedPodcastHistory storage history = encryptedHistories[historyId];
        DecryptedPodcastRecommendation storage recommendation = decryptedRecommendations[historyId];
        require(!recommendation.isRevealed, "Recommendation already revealed");

        // Verify decryption proof
        FHE.checkSignatures(requestId, cleartexts, proof);

        // Process decrypted recommendation results
        string[] memory results = abi.decode(cleartexts, (string[]));

        recommendation.recommendedPodcasts = results;
        recommendation.isRevealed = true;

        emit RecommendationDecrypted(historyId);
    }

    /// @notice Get decrypted podcast recommendation details
    function getDecryptedRecommendation(uint256 historyId) public view returns (
        string[] memory recommendedPodcasts,
        bool isRevealed
    ) {
        DecryptedPodcastRecommendation storage recommendation = decryptedRecommendations[historyId];
        return (recommendation.recommendedPodcasts, recommendation.isRevealed);
    }

    /// @notice Get encrypted podcast count
    function getEncryptedPodcastCount(string memory podcastName) public view returns (euint32) {
        return encryptedPodcastCount[podcastName];
    }

    /// @notice Request podcast count decryption
    function requestPodcastCountDecryption(string memory podcastName) public {
        euint32 count = encryptedPodcastCount[podcastName];
        require(FHE.isInitialized(count), "Podcast not found");

        bytes32 ;
        ciphertexts[0] = FHE.toBytes32(count);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptPodcastCount.selector);
    }

    /// @notice Callback for decrypted podcast count
    function decryptPodcastCount(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        // Use requestId to map back to the podcast name (optional)
        uint32 count = abi.decode(cleartexts, (uint32));
        // Handle decrypted podcast count as needed
    }

    // Helper functions
    function bytes32ToUint(bytes32 b) private pure returns (uint256) {
        return uint256(b);
    }
}
