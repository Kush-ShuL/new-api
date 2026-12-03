package controller

import (
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

func PreparePlayground(c *gin.Context) {
	var newAPIError *types.NewAPIError

	defer func() {
		if newAPIError != nil {
			c.AbortWithStatusJSON(newAPIError.StatusCode, gin.H{
				"error": newAPIError.ToOpenAIError(common.UpstreamAddresses(c)...),
			})
		}
	}()

	useAccessToken := c.GetBool("use_access_token")
	if useAccessToken {
		newAPIError = types.NewError(errors.New(i18n.T(c, i18n.MsgRelayAccessTokenUnsupported)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
		return
	}

	const groupHeader = "New-Api-Playground-Group"
	requestedGroup, err := url.PathUnescape(c.GetHeader(groupHeader))
	c.Request.Header.Del(groupHeader)
	if err != nil {
		newAPIError = types.NewErrorWithStatusCode(err, types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
		return
	}
	if requestedGroup == "" && c.FullPath() == "/pg/chat/completions" {
		var request dto.PlayGroundRequest
		if err := common.UnmarshalBodyReusable(c, &request); err != nil {
			status := http.StatusBadRequest
			if errors.Is(err, common.ErrRequestBodyTooLarge) {
				status = http.StatusRequestEntityTooLarge
			}
			message := i18n.T(c, i18n.MsgDistributorInvalidPlayground, map[string]any{"Error": err.Error()})
			newAPIError = types.NewErrorWithStatusCode(errors.New(message), types.ErrorCodeInvalidRequest, status, types.ErrOptionWithSkipRetry())
			return
		}
		requestedGroup = request.Group
	}

	group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	if requestedGroup != "" && requestedGroup != group {
		if !service.GroupInUserUsableGroups(group, requestedGroup) {
			newAPIError = types.NewErrorWithStatusCode(errors.New(i18n.T(c, i18n.MsgDistributorGroupAccessDenied)), types.ErrorCodeAccessDenied, http.StatusForbidden, types.ErrOptionWithSkipRetry())
			return
		}
		group = requestedGroup
	}

	userId := c.GetInt("id")

	// Write user context to ensure acceptUnsetRatio is available
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		newAPIError = types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		return
	}
	userCache.WriteContext(c)
	common.SetContextKey(c, constant.ContextKeyUsingGroup, group)

	tempToken := &model.Token{
		UserId: userId,
		Name:   "playground-" + group,
		Group:  group,
	}
	_ = middleware.SetupContextForToken(c, tempToken)

	// Use the public protocol path for selection, endpoint policies and relay.
	// Gin's matched route remains /pg/... for dashboard session authorization.
	c.Request.URL.Path = "/v1" + strings.TrimPrefix(c.FullPath(), "/pg")
	c.Request.URL.RawPath = ""
	c.Next()
}
