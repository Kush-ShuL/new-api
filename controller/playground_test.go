package controller

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPlaygroundImageEditKeepsMultipartParameters(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{Username: "playground-image-test", Group: "default"}
	require.NoError(t, db.Create(&user).Error)

	router := gin.New()
	router.POST("/pg/images/edits", func(c *gin.Context) {
		c.Set("id", user.Id)
		common.SetContextKey(c, constant.ContextKeyUsingGroup, user.Group)
	}, PreparePlayground, func(c *gin.Context) {
		mode := relayconstant.Path2RelayMode(c.Request.URL.Path)
		require.Equal(t, relayconstant.RelayModeImagesEdits, mode)
		input, err := helper.GetAndValidOpenAIImageRequest(c, mode)
		require.NoError(t, err)
		assert.Equal(t, "image-model", input.Model)
		assert.Equal(t, "Edit the lake", input.Prompt)
		assert.Equal(t, "1536x1024", input.Size)
		body, err := (&openai.Adaptor{}).ConvertImageRequest(c, &relaycommon.RelayInfo{RelayMode: mode}, *input)
		require.NoError(t, err)
		reader, ok := body.(io.Reader)
		require.True(t, ok)
		upstream := httptest.NewRequest(http.MethodPost, "/v1/images/edits", reader)
		upstream.Header.Set("Content-Type", c.Request.Header.Get("Content-Type"))
		require.NoError(t, upstream.ParseMultipartForm(1<<20))
		images := upstream.MultipartForm.File["image[]"]
		require.Len(t, images, 2)
		for i, name := range []string{"sky.png", "lake.png"} {
			assert.Equal(t, name, images[i].Filename)
			file, err := images[i].Open()
			require.NoError(t, err)
			content, err := io.ReadAll(file)
			require.NoError(t, file.Close())
			require.NoError(t, err)
			assert.Equal(t, "reference "+name, string(content))
		}
		c.Status(http.StatusNoContent)
	})

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for key, value := range map[string]string{"model": "image-model", "prompt": "Edit the lake", "size": "1536x1024"} {
		require.NoError(t, writer.WriteField(key, value))
	}
	for _, name := range []string{"sky.png", "lake.png"} {
		file, err := writer.CreateFormFile("image[]", name)
		require.NoError(t, err)
		_, err = io.WriteString(file, "reference "+name)
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())

	request := httptest.NewRequest(http.MethodPost, "/pg/images/edits", &body)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	assert.Equal(t, http.StatusNoContent, response.Code, response.Body.String())
}

func TestPreparePlaygroundUsesAuthorizedGroupAndPublicProtocol(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{Id: 98241, Username: "playground-test", Group: "测试组"}
	require.NoError(t, db.Create(&user).Error)

	router := gin.New()
	router.POST("/pg/decisions", func(c *gin.Context) {
		c.Set("id", user.Id)
		common.SetContextKey(c, constant.ContextKeyUsingGroup, user.Group)
	}, PreparePlayground, func(c *gin.Context) {
		info, err := relaycommon.GenRelayInfo(c, types.RelayFormatOpenAIDecisions, nil, nil)
		require.NoError(t, err)
		assert.True(t, info.IsPlayground)
		assert.Equal(t, user.Group, info.UsingGroup)
		assert.Equal(t, "/pg/decisions", c.FullPath())
		assert.Equal(t, "/v1/decisions", info.RequestURLPath)
		assert.Empty(t, c.GetHeader("New-Api-Playground-Group"))
		c.Status(http.StatusNoContent)
	})

	for _, tt := range []struct {
		group  string
		status int
	}{
		{user.Group, http.StatusNoContent},
		{"unavailable-playground-test-group", http.StatusForbidden},
	} {
		req := httptest.NewRequest(http.MethodPost, "/pg/decisions", strings.NewReader(`{"model":"decision"}`))
		req.Header.Set("New-Api-Playground-Group", url.PathEscape(tt.group))
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		assert.Equal(t, tt.status, response.Code)
	}
}
